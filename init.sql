CREATE TABLE IF NOT EXISTS ticket_pools (
    event_id VARCHAR(50) PRIMARY KEY,
    total INTEGER NOT NULL CHECK (total >= 0),
    available INTEGER NOT NULL CHECK (available >= 0 AND available <= total)
);

CREATE TABLE IF NOT EXISTS issued_tickets (
    id SERIAL PRIMARY KEY,
    event_id VARCHAR(50) NOT NULL REFERENCES ticket_pools(event_id) ON DELETE CASCADE,
    user_id VARCHAR(50) NOT NULL,
    ticket_number INTEGER NOT NULL CHECK (ticket_number > 0),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_issued_tickets_event_ticket UNIQUE (event_id, ticket_number)
);

CREATE INDEX IF NOT EXISTS idx_issued_tickets_event_user
ON issued_tickets (event_id, user_id);

CREATE INDEX IF NOT EXISTS idx_issued_tickets_event_created_at
ON issued_tickets (event_id, created_at DESC);
