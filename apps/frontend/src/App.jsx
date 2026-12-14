import { useEffect, useRef, useState } from 'react';
import Icon from './Icon';
import Services, { checkServices, serviceSummary } from './Services';
import './style.css';

const columns = {pending: 'Pendientes', in_progress: 'En curso', done: 'Completadas'};
const priorities = {high: 'Alta', medium: 'Media', low: 'Baja'};
const initialFilters = {query: '', owner: '', status: ''};
const tagColors = {'CI/CD': 'purple', Datos: 'teal', Docker: 'blue', Redes: 'orange', Seguridad: 'rose', API: 'blue', Frontend: 'purple'};

async function request(path, options = {}) {
  const result = await fetch('/api/' + path, {signal: AbortSignal.timeout(9000), ...options});
  const data = await result.json().catch(() => null);
  if (!result.ok || !data) throw new Error(data?.error || 'No se pudo conectar con la API.');
  return data;
}

function Filter({label, value, options, icon, onChange}) {
  return <label className={value ? 'filter selected' : 'filter'}>
    <Icon name={icon} size={17}/><span>{options[value] || label}</span><Icon name="down" size={15}/>
    <select aria-label={label} value={value} onChange={event => onChange(event.target.value)}>
      <option value="">{label}</option>
      {Object.entries(options).map(([id, name]) => <option value={id} key={id}>{name}</option>)}
    </select>
  </label>;
}

function TaskCard({task, edit, drag, list}) {
  const initials = task.username.split(' ').map(word => word[0]).join('').slice(0, 2).toUpperCase();
  return <button className="card" draggable={!list} onClick={() => edit(task)}
    onDragStart={event => drag(event, task)} onDragEnd={() => drag(null, null)}
    aria-label={`Editar ${task.title}, ${task.username}, ${columns[task.status]}`}>
    <span className="card-head">
      <span className={'tag ' + (tagColors[task.category] || 'gray')}>{task.category}</span>
      <span className="task-id">TM-{String(task.id).padStart(3, '0')}</span>
    </span>
    <strong>{task.title}</strong>
    {list && <span className="list-status"><StatusIcon status={task.status}/>{columns[task.status]}</span>}
    <span className="card-foot">
      <span className="person"><span className={`avatar color-${task.user_id % 4}`}>{initials}</span>{task.username}</span>
      <span className={'priority ' + task.priority}><i/><i/><i/>{priorities[task.priority]}</span>
    </span>
  </button>;
}

function StatusIcon({status}) {
  return <span aria-hidden="true" className={'status ' + status}>{status === 'done' && <Icon name="check" size={12}/>}</span>;
}

function TaskEditor({task, users, categories, close, save, busy, error}) {
  const dialog = useRef(null);
  const [draft, setDraft] = useState(task);
  const [deleting, setDeleting] = useState(false);
  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => element.close();
  }, []);
  function field(key) {
    return {value: draft[key], onChange: event => setDraft({...draft, [key]: event.target.value})};
  }
  return <dialog ref={dialog} onCancel={event => {event.preventDefault(); if (!busy) close();}}
    aria-labelledby="modal-title">
    <form onSubmit={event => {
      event.preventDefault();
      save(deleting ? task : {...draft, user_id: Number(draft.user_id)}, deleting);
    }}>
      <div className="modal-title">
        <h2 id="modal-title">{deleting ? '¿Eliminar esta tarea?' : task.id ? 'Editar tarea' : 'Nueva tarea'}</h2>
        <button type="button" className="icon" aria-label="Cerrar" onClick={close} disabled={busy}><Icon name="close"/></button>
      </div>
      {deleting ? <p className="confirm">{task.title}</p> : <fieldset disabled={busy}>
        <label className="wide">Título<input autoFocus required maxLength={255} {...field('title')} placeholder="¿Qué hay que hacer?"/></label>
        <label>Responsable<select {...field('user_id')} required>
          {users.map(user => <option value={user.id} key={user.id}>{user.username}</option>)}
        </select></label>
        <label>Estado<select {...field('status')}>
          {Object.entries(columns).map(([id,name]) => <option value={id} key={id}>{name}</option>)}
        </select></label>
        <label>Categoría<select {...field('category')}>
          {categories.map(category => <option key={category}>{category}</option>)}
        </select></label>
        <label>Prioridad<select {...field('priority')}>
          {Object.entries(priorities).map(([id,name]) => <option value={id} key={id}>{name}</option>)}
        </select></label>
      </fieldset>}
      {error && <p role="alert" className="error">{error}</p>}
      <footer>
        {task.id && !deleting && <button className="delete" type="button" disabled={busy} onClick={() => setDeleting(true)}><Icon name="delete" size={16}/>Eliminar</button>}
        <button type="button" disabled={busy} onClick={deleting ? () => setDeleting(false) : close}>Cancelar</button>
        <button className={deleting ? 'danger' : 'primary'} type="submit" disabled={busy || (!deleting && !draft.title.trim())}>
          {busy ? 'Guardando…' : deleting ? 'Eliminar tarea' : task.id ? 'Guardar cambios' : 'Crear tarea'}
        </button>
      </footer>
    </form>
  </dialog>;
}

export default function App() {
  const [page, setPage] = useState(() => location.hash === '#servicios' ? 'services' : 'board');
  useEffect(() => {
    const sync = () => setPage(location.hash === '#servicios' ? 'services' : 'board');
    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  }, []);
  const [tasks, setTasks] = useState([]);
  const [users, setUsers] = useState([]);
  const [categories, setCategories] = useState([]);
  const [filters, setFilters] = useState(initialFilters);
  const [list, setList] = useState(false);
  const [health, setHealth] = useState(null);
  const [checkedAt, setCheckedAt] = useState('');
  const [editor, setEditor] = useState(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [dragged, setDragged] = useState(null);
  const [target, setTarget] = useState('');
  const refreshId = useRef(0);
  const healthId = useRef(0);

  async function refreshHealth() {
    const id = ++healthId.current;
    const result = await checkServices();
    if (healthId.current !== id) return;
    setHealth(result);
    setCheckedAt(new Date().toLocaleTimeString('es-ES'));
  }

  async function refreshBoard() {
    const id = ++refreshId.current;
    setLoading(true);
    setError('');
    try {
      const [board, team] = await Promise.all([request('tasks'), request('users')]);
      if (id !== refreshId.current) return;
      setTasks([...board.data].reverse());
      setUsers(team.data);
      setCategories(team.categories);
    } catch {
      if (id === refreshId.current) setError('No se pudo actualizar el tablero. Vuelve a intentarlo.');
    } finally {
      if (id === refreshId.current) setLoading(false);
    }
  }

  useEffect(() => {
    refreshBoard();
    refreshHealth();
    const timer = setInterval(refreshHealth, 30000);
    return () => clearInterval(timer);
  }, []);

  function edit(task) {
    if (busy || loading) return;
    setError('');
    setEditor(task);
  }
  function create(status) {
    edit({title: '', status: status || filters.status || 'pending', category: 'General',
      priority: 'medium', user_id: filters.owner || users[0]?.id, requestId: crypto.randomUUID()});
  }

  async function save(task, deleting = false) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const headers = {'Content-Type': 'application/json'};
      if (!task.id) headers['Idempotency-Key'] = task.requestId;
      await request(task.id ? 'tasks/' + task.id : 'tasks', {
        method: deleting ? 'DELETE' : task.id ? 'PUT' : 'POST',
        headers,
        body: JSON.stringify(deleting ? {version: task.version} : task)
      });
      setEditor(null);
      if (!task.id) setFilters(initialFilters);
      await refreshBoard();
    } catch (failure) {
      setError(failure.name === 'TimeoutError' ? 'Tiempo agotado. Actualiza el tablero para comprobar el resultado.' : failure.message);
    } finally {
      setBusy(false);
    }
  }

  function drag(event, task) {
    if (task) {
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', String(task.id));
    }
    setDragged(task);
    setTarget('');
  }

  const done = tasks.filter(task => task.status === 'done').length;
  const percent = tasks.length ? Math.round(done / tasks.length * 100) : 0;
  const filterActive = Object.values(filters).some(Boolean);
  const visible = tasks.filter(task =>
    (!filters.status || task.status === filters.status) &&
    (!filters.owner || task.user_id === Number(filters.owner)) &&
    [task.title, task.category, task.username, 'TM-' + String(task.id).padStart(3, '0')]
      .join(' ').toLowerCase().includes(filters.query.trim().toLowerCase())
  );
  const summary = serviceSummary(health);
  const canCreate = !loading && !busy && users.length > 0;
  const card = task => <TaskCard key={task.id} task={task} edit={edit} drag={drag} list={list}/>;

  return <>
    <header><div className="shell top">
      <div className="brand"><span className="logo" aria-hidden="true"><i/><i/><i/></span>Task Manager</div>
      <nav>
        <button aria-pressed={page === 'board'} onClick={() => {location.hash='tablero'}}><Icon name="board"/>Tablero</button>
        <button aria-pressed={page === 'services'} onClick={() => {location.hash='servicios'}}><Icon name="service"/>Servicios</button>
      </nav>
      <button className={summary === 'Servicios operativos' ? 'health green' : 'health amber'}
        onClick={() => {location.hash='servicios'}}><i className="dot"/>{summary}</button>
    </div></header>
    <main className="shell">
      {page === 'services' ? <Services health={health} checkedAt={checkedAt} refresh={refreshHealth}/> : <>
        <div className="heading">
          <div><h1>Tablero de tareas</h1>
            <div className="progress">
              <span>{done} de {tasks.length} completadas</span>
              <progress max="100" value={percent} aria-label="Progreso del tablero"/><b>{percent}%</b>
            </div>
          </div>
          <button className="primary" disabled={!canCreate} onClick={() => create()}><Icon name="plus" size={20}/>Nueva tarea</button>
        </div>
        <div className="tools">
          <label className="search"><Icon name="search"/><input type="search" aria-label="Buscar tareas" placeholder="Buscar tareas…" value={filters.query} onChange={e => setFilters({...filters, query: e.target.value})}/></label>
          <Filter label="Responsable" icon="users" value={filters.owner}
            options={Object.fromEntries(users.map(user => [user.id, user.username]))}
            onChange={owner => setFilters({...filters, owner})}/>
          <Filter label="Estado" icon="filter" value={filters.status} options={columns} onChange={status => setFilters({...filters, status})}/>
          {filterActive && <button className="clear" onClick={() => setFilters(initialFilters)}>Limpiar</button>}
          <div className="views">
            <button className="icon" aria-label="Actualizar tablero" title="Actualizar tablero" disabled={busy || loading} onClick={() => {refreshBoard(); refreshHealth();}}><Icon name="refresh"/></button>
            <div className="switch">
              <button aria-label="Vista de tablero" aria-pressed={!list} onClick={() => setList(false)}><Icon name="board"/></button>
              <button aria-label="Vista de lista" aria-pressed={list} onClick={() => setList(true)}><Icon name="list"/></button>
            </div>
          </div>
        </div>
        {error && !editor && <p className="error" role="alert">{error}</p>}
        {loading && !tasks.length ? <p role="status">Cargando tablero…</p> :
          filterActive && !visible.length ? <p className="empty">Ninguna tarea coincide con los filtros.</p> :
          list ? <section className="list">{visible.length ? visible.map(card) : <p className="empty">Todavía no hay tareas.</p>}</section> :
          <section className={filters.status ? 'board single' : 'board'} aria-label="Tablero Kanban">
            {Object.entries(columns).filter(([id]) => !filters.status || id === filters.status).map(([id, name]) => {
              const items = visible.filter(task => task.status === id);
              return <section key={id} className={target === id ? 'lane target' : 'lane'} aria-label={name}
                onDragOver={event => {if (dragged) {event.preventDefault(); setTarget(id);}}}
                onDrop={event => {
                  event.preventDefault();
                  if (dragged && dragged.status !== id) save({...dragged, status: id});
                  drag(null, null);
                }}>
                <div className="lane-head"><StatusIcon status={id}/><h2>{name}</h2><span className="count">{items.length}</span>
                  <button disabled={!canCreate} className="icon" aria-label={'Nueva tarea en ' + name} onClick={() => create(id)}><Icon name="plus"/></button>
                </div>
                {items.map(card)}
                {!items.length && <span className="empty">Sin tareas</span>}
              </section>;
            })}
          </section>}
      </>}
    </main>
    {editor && <TaskEditor task={editor} users={users} categories={categories}
      close={() => {setEditor(null); setError('');}} save={save} busy={busy} error={error}/>}
  </>;
}
