const paths = {
  board: 'M3 4h18v16H3z M9 4v16 M15 4v16',
  service: 'M2 12h5l3-9 4 18 3-9h5',
  plus: 'M12 5v14 M5 12h14',
  close: 'M5 5l14 14 M19 5L5 19',
  refresh: 'M20 5v5h-5 M4 19v-5h5 M4.5 9a8 8 0 0 1 14-2l1.5 3 M19.5 15a8 8 0 0 1-14 2L4 14',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0 M15 15l6 6',
  users: 'M15 20v-1a5 5 0 0 0-5-5H7a5 5 0 0 0-5 5v1 M12 7a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0 M16 4a3.5 3.5 0 0 1 0 6.5 M18 14a5 5 0 0 1 4 5v1',
  filter: 'M3 7h8m4 0h6M3 17h3m4 0h11 M15 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0 M10 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
  down: 'M6 9l6 6 6-6',
  list: 'M8 5h13M8 12h13M8 19h13M3 5h.2M3 12h.2M3 19h.2',
  check: 'M5 12l5 5L20 7',
  delete: 'M3 6h18 M9 6V3h6v3 M5 6l1 15h12l1-15 M10 10v7 M14 10v7',
  database: 'M4 6a8 3 0 1 0 16 0 8 3 0 1 0-16 0 M4 6v12a8 3 0 0 0 16 0V6 M4 12a8 3 0 0 0 16 0',
  server: 'M3 4h18v6H3z M3 14h18v6H3z M7 7h1 M7 17h1',
  web: 'M3 4h18v16H3z M3 9h18 M6 6.5h.1 M9 6.5h.1',
  cache: 'M12 3l10 5-10 5L2 8z M2 12l10 5 10-5 M2 16l10 5 10-5',
  code: 'M7 7l-5 5 5 5 M17 7l5 5-5 5 M14 3l-4 18'
};

export default function Icon({name, size = 18}) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={paths[name]} />
  </svg>;
}
