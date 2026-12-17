package gateway

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"time"

	_ "modernc.org/sqlite"
)

// SQLiteTaskQueue is a durable TaskQueue backed by SQLite. Tasks survive
// gateway restarts: rows are inserted on Push and deleted on Pop inside a
// transaction, so a crashed consumer leaves work re-queued for the next
// process. Satisfies the same interface as MemoryTaskQueue.
type SQLiteTaskQueue struct {
	db *sql.DB
}

// NewSQLiteTaskQueue opens (creating if needed) a SQLite queue at path.
// Pass ":memory:" for tests; use a file path for durability.
func NewSQLiteTaskQueue(path string) (*SQLiteTaskQueue, error) {
	db, err := sql.Open("sqlite", path+"?_pragma=busy_timeout(5000)&_pragma=journal_mode(WAL)")
	if err != nil {
		return nil, fmt.Errorf("open sqlite queue: %w", err)
	}
	// Single writer is plenty for a dispatch queue; WAL keeps reads cheap.
	db.SetMaxOpenConns(1)
	if _, err := db.Exec(`CREATE TABLE IF NOT EXISTS task_queue (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		payload TEXT NOT NULL,
		created_at TEXT NOT NULL
	)`); err != nil {
		db.Close()
		return nil, fmt.Errorf("init task_queue schema: %w", err)
	}
	return &SQLiteTaskQueue{db: db}, nil
}

// Close releases the database handle.
func (q *SQLiteTaskQueue) Close() error { return q.db.Close() }

func (q *SQLiteTaskQueue) Push(task TaskDispatchPayload) error {
	if task.CreatedAt.IsZero() {
		task.CreatedAt = time.Now()
	}
	data, err := json.Marshal(task)
	if err != nil {
		return fmt.Errorf("marshal task: %w", err)
	}
	_, err = q.db.Exec(
		`INSERT INTO task_queue (payload, created_at) VALUES (?, ?)`,
		string(data), task.CreatedAt.UTC().Format(time.RFC3339Nano),
	)
	return err
}

// Pop removes and returns the oldest queued task, or nil when empty.
func (q *SQLiteTaskQueue) Pop() (*TaskDispatchPayload, error) {
	ctx := context.Background()
	tx, err := q.db.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()

	var id int64
	var payload string
	err = tx.QueryRowContext(ctx,
		`SELECT id, payload FROM task_queue ORDER BY id LIMIT 1`).Scan(&id, &payload)
	if err == sql.ErrNoRows {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	if _, err := tx.ExecContext(ctx, `DELETE FROM task_queue WHERE id = ?`, id); err != nil {
		return nil, err
	}
	if err := tx.Commit(); err != nil {
		return nil, err
	}

	var task TaskDispatchPayload
	if err := json.Unmarshal([]byte(payload), &task); err != nil {
		return nil, fmt.Errorf("unmarshal queued task: %w", err)
	}
	return &task, nil
}

func (q *SQLiteTaskQueue) Len() int {
	var n int
	if err := q.db.QueryRow(`SELECT COUNT(*) FROM task_queue`).Scan(&n); err != nil {
		return 0
	}
	return n
}
