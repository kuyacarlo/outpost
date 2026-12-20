// Package model holds the JSON shapes shared by the store, API and engine.
package model

// TaskSpec is one node in a pipeline DAG.
type TaskSpec struct {
	ID          string   `json:"id"`
	Type        string   `json:"type"`
	Query       string   `json:"query,omitempty"`
	OutputTable string   `json:"output_table,omitempty"`
	Code        string   `json:"code,omitempty"`
	Handler     string   `json:"handler,omitempty"`
	DependsOn   []string `json:"depends_on,omitempty"`
	Tests       []string `json:"tests,omitempty"`
}

// PipelineSpec is the user-submitted pipeline definition.
type PipelineSpec struct {
	ID          string     `json:"id,omitempty"`
	Name        string     `json:"name"`
	Description string     `json:"description,omitempty"`
	Tasks       []TaskSpec `json:"tasks"`
}

// Pipeline is a stored spec with timestamps.
type Pipeline struct {
	PipelineSpec
	CreatedAt string `json:"created_at"`
	UpdatedAt string `json:"updated_at"`
}

// TaskState is the per-run state of a task.
type TaskState struct {
	ID         string `json:"id"`
	Type       string `json:"type"`
	Status     string `json:"status"`
	Output     any    `json:"output"`
	Error      string `json:"error"`
	DurationMS int64  `json:"duration_ms"`
}

// Run is a stored pipeline execution.
type Run struct {
	ID         string         `json:"id"`
	PipelineID string         `json:"pipeline_id"`
	Status     string         `json:"status"`
	Trigger    string         `json:"trigger"`
	Payload    map[string]any `json:"payload"`
	Error      string         `json:"error"`
	CreatedAt  string         `json:"created_at"`
	StartedAt  string         `json:"started_at"`
	FinishedAt string         `json:"finished_at"`
	DurationMS int64          `json:"duration_ms"`
	Tasks      []TaskState    `json:"tasks"`

	// Spec is the snapshot used to execute the run; not serialized in API output.
	Spec PipelineSpec `json:"-"`
}

// DispatchedTask is a single handler task created via /tasks/dispatch.
type DispatchedTask struct {
	ID         string         `json:"id"`
	PipelineID string         `json:"pipeline_id"`
	TaskName   string         `json:"task_name"`
	Status     string         `json:"status"`
	Payload    map[string]any `json:"payload"`
	Output     any            `json:"output"`
	Error      string         `json:"error"`
	CreatedAt  string         `json:"created_at"`
	FinishedAt string         `json:"finished_at"`
}

// TableColumn describes a user table column.
type TableColumn struct {
	Name string `json:"name"`
	Type string `json:"type"`
}

// TableInfo summarizes one user table in the catalog.
type TableInfo struct {
	Name string `json:"name"`
	Rows int64  `json:"rows"`
}

// TablePreview is the response of GET /api/v1/tables/{name}.
type TablePreview struct {
	Name     string        `json:"name"`
	Columns  []TableColumn `json:"columns"`
	Rows     [][]any       `json:"rows"`
	RowCount int64         `json:"row_count"`
}
