import{CHANGE_LOG_MIGRATION as s}from"./change-log-migration.js";const T=`CREATE TABLE IF NOT EXISTS assistant_sessions (
  id TEXT PRIMARY KEY, updated_at TEXT NOT NULL, json TEXT NOT NULL
) STRICT;
CREATE TABLE IF NOT EXISTS assistant_messages (
  id TEXT PRIMARY KEY, session_id TEXT NOT NULL, seq INTEGER NOT NULL, text TEXT NOT NULL, json TEXT NOT NULL,
  UNIQUE (session_id, seq)
) STRICT;
CREATE TABLE IF NOT EXISTS assistant_citations (
  id TEXT PRIMARY KEY, message_id TEXT NOT NULL, json TEXT NOT NULL
) STRICT;
CREATE INDEX IF NOT EXISTS assistant_citations_message ON assistant_citations(message_id);
CREATE TABLE IF NOT EXISTS assistant_citation_views (
  citation_id TEXT NOT NULL, revision_id TEXT NOT NULL, artifact_key TEXT NOT NULL, json TEXT NOT NULL,
  PRIMARY KEY (citation_id, revision_id)
) STRICT;
CREATE TABLE IF NOT EXISTS assistant_action_proposals (
  id TEXT PRIMARY KEY, session_id TEXT NOT NULL, message_id TEXT NOT NULL, status TEXT NOT NULL, json TEXT NOT NULL
) STRICT;
CREATE INDEX IF NOT EXISTS assistant_action_proposals_session ON assistant_action_proposals(session_id, status);
CREATE TABLE IF NOT EXISTS assistant_memory_proposals (
  id TEXT PRIMARY KEY, session_id TEXT NOT NULL, message_id TEXT NOT NULL, status TEXT NOT NULL, json TEXT NOT NULL
) STRICT;
CREATE INDEX IF NOT EXISTS assistant_memory_proposals_session ON assistant_memory_proposals(session_id);
CREATE TABLE IF NOT EXISTS assistant_memories (
  id TEXT PRIMARY KEY, version INTEGER NOT NULL, json TEXT NOT NULL
) STRICT;`,N=`${T}
${s}`,i=`CREATE TABLE IF NOT EXISTS assistant_summaries (
  id TEXT PRIMARY KEY, session_id TEXT NOT NULL, version INTEGER NOT NULL, covers_through_seq INTEGER NOT NULL,
  fingerprint TEXT NOT NULL, json TEXT NOT NULL, UNIQUE (session_id, version)
) STRICT;
CREATE INDEX IF NOT EXISTS assistant_summaries_session ON assistant_summaries(session_id, version);`,t=`CREATE TABLE IF NOT EXISTS assistant_selections (
  id TEXT PRIMARY KEY, session_id TEXT NOT NULL, revision_id TEXT NOT NULL, created_at TEXT NOT NULL, json TEXT NOT NULL
) STRICT;
CREATE INDEX IF NOT EXISTS assistant_selections_session ON assistant_selections(session_id);`,a=`CREATE TABLE IF NOT EXISTS assistant_plans (
  id TEXT PRIMARY KEY, session_id TEXT NOT NULL, message_id TEXT NOT NULL, status TEXT NOT NULL, json TEXT NOT NULL
) STRICT;
CREATE INDEX IF NOT EXISTS assistant_plans_session ON assistant_plans(session_id, status);
CREATE UNIQUE INDEX IF NOT EXISTS assistant_plans_one_running ON assistant_plans(status) WHERE status = 'running';
CREATE UNIQUE INDEX IF NOT EXISTS assistant_action_proposals_plan_step ON assistant_action_proposals(json_extract(json, '$.plan_id'), json_extract(json, '$.plan_step'))
  WHERE json_extract(json, '$.plan_id') IS NOT NULL AND status <> 'expired';`;export{T as ASSISTANT_MIGRATION,N as PROJECT_MIGRATION_12,i as PROJECT_MIGRATION_13,t as PROJECT_MIGRATION_14,a as PROJECT_MIGRATION_16};
