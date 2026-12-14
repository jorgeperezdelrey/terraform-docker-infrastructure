FROM grafana/grafana:13.3.3@sha256:0446304a3080a17bd1a795e37471547791d04ca3a72f40279013202e04a61e64
COPY datasource.yml /etc/grafana/provisioning/datasources/tfboard.yaml
COPY provider.yml /etc/grafana/provisioning/dashboards/tfboard.yaml
COPY dashboard.json /opt/tfboard/dashboard.json
