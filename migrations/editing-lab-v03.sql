-- Apply only after checking Neon project/branch identity. No existing tables modified.
CREATE SCHEMA IF NOT EXISTS editing_lab;
CREATE TABLE IF NOT EXISTS editing_lab.state (
  id integer PRIMARY KEY CHECK (id=1),
  revision bigint NOT NULL CHECK (revision>0),
  data jsonb NOT NULL CHECK (jsonb_typeof(data)='object'),
  updated_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON SCHEMA editing_lab FROM PUBLIC;
REVOKE ALL ON TABLE editing_lab.state FROM PUBLIC;
