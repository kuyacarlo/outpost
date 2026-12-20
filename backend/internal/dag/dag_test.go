package dag

import (
	"reflect"
	"strings"
	"testing"

	"outpost/backend/internal/model"
)

func baseSpec(tasks ...model.TaskSpec) model.PipelineSpec {
	return model.PipelineSpec{ID: "p", Name: "Pipeline", Tasks: tasks}
}

func TestValidateAcceptsAllTaskTypes(t *testing.T) {
	spec := baseSpec(
		model.TaskSpec{ID: "a", Type: "sql", Query: "SELECT 1"},
		model.TaskSpec{ID: "b", Type: "python", Code: "result = 1", DependsOn: []string{"a"}},
		model.TaskSpec{ID: "c", Type: "handler", Handler: "echo", DependsOn: []string{"b"}},
	)
	if err := Validate(spec); err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
}

func TestValidateRequiresID(t *testing.T) {
	err := Validate(model.PipelineSpec{Name: "x", Tasks: []model.TaskSpec{{ID: "a", Type: "sql", Query: "SELECT 1"}}})
	if err == nil || !strings.Contains(err.Error(), "id") {
		t.Fatalf("expected id error, got %v", err)
	}
}

func TestValidateSlugSafeID(t *testing.T) {
	spec := baseSpec(model.TaskSpec{ID: "a", Type: "sql", Query: "SELECT 1"})
	spec.ID = "bad id!"
	if err := Validate(spec); err == nil {
		t.Fatal("expected slug error")
	}
}

func TestValidateRequiresName(t *testing.T) {
	spec := baseSpec(model.TaskSpec{ID: "a", Type: "sql", Query: "SELECT 1"})
	spec.Name = ""
	if err := Validate(spec); err == nil {
		t.Fatal("expected name error")
	}
}

func TestValidateRequiresTasks(t *testing.T) {
	spec := model.PipelineSpec{ID: "p", Name: "n"}
	if err := Validate(spec); err == nil {
		t.Fatal("expected task error")
	}
}

func TestValidateRejectsDuplicateTaskIDs(t *testing.T) {
	spec := baseSpec(
		model.TaskSpec{ID: "a", Type: "sql", Query: "SELECT 1"},
		model.TaskSpec{ID: "a", Type: "sql", Query: "SELECT 2"},
	)
	if err := Validate(spec); err == nil {
		t.Fatal("expected duplicate error")
	}
}

func TestValidateRejectsUnknownTaskType(t *testing.T) {
	spec := baseSpec(model.TaskSpec{ID: "a", Type: "ruby", Code: "puts 1"})
	if err := Validate(spec); err == nil {
		t.Fatal("expected type error")
	}
}

func TestValidateRequiresSQLQuery(t *testing.T) {
	spec := baseSpec(model.TaskSpec{ID: "a", Type: "sql"})
	if err := Validate(spec); err == nil {
		t.Fatal("expected query error")
	}
}

func TestValidateRequiresPythonCode(t *testing.T) {
	spec := baseSpec(model.TaskSpec{ID: "a", Type: "python"})
	if err := Validate(spec); err == nil {
		t.Fatal("expected code error")
	}
}

func TestValidateRequiresHandlerName(t *testing.T) {
	spec := baseSpec(model.TaskSpec{ID: "a", Type: "handler"})
	if err := Validate(spec); err == nil {
		t.Fatal("expected handler error")
	}
}

func TestValidateRejectsSelfDependency(t *testing.T) {
	spec := baseSpec(model.TaskSpec{ID: "a", Type: "sql", Query: "SELECT 1", DependsOn: []string{"a"}})
	if err := Validate(spec); err == nil {
		t.Fatal("expected self dependency error")
	}
}

func TestValidateRejectsUnknownDependency(t *testing.T) {
	spec := baseSpec(model.TaskSpec{ID: "a", Type: "sql", Query: "SELECT 1", DependsOn: []string{"b"}})
	if err := Validate(spec); err == nil {
		t.Fatal("expected unknown dependency error")
	}
}

func TestValidateRejectsCycle(t *testing.T) {
	spec := baseSpec(
		model.TaskSpec{ID: "a", Type: "sql", Query: "SELECT 1", DependsOn: []string{"b"}},
		model.TaskSpec{ID: "b", Type: "sql", Query: "SELECT 1", DependsOn: []string{"a"}},
	)
	if err := Validate(spec); err == nil || !strings.Contains(err.Error(), "cycle") {
		t.Fatalf("expected cycle error, got %v", err)
	}
}

func TestOrderRespectsDependencies(t *testing.T) {
	spec := baseSpec(
		model.TaskSpec{ID: "final", Type: "sql", Query: "SELECT 1", DependsOn: []string{"mid"}},
		model.TaskSpec{ID: "mid", Type: "sql", Query: "SELECT 1", DependsOn: []string{"first"}},
		model.TaskSpec{ID: "first", Type: "sql", Query: "SELECT 1"},
		model.TaskSpec{ID: "other", Type: "sql", Query: "SELECT 1"},
	)
	got, err := Order(spec)
	if err != nil {
		t.Fatal(err)
	}
	want := []string{"first", "other", "mid", "final"}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("got %v want %v", got, want)
	}
}

func TestDownstreamTransitive(t *testing.T) {
	spec := baseSpec(
		model.TaskSpec{ID: "a", Type: "sql", Query: "SELECT 1"},
		model.TaskSpec{ID: "b", Type: "sql", Query: "SELECT 1", DependsOn: []string{"a"}},
		model.TaskSpec{ID: "c", Type: "sql", Query: "SELECT 1", DependsOn: []string{"b"}},
		model.TaskSpec{ID: "d", Type: "sql", Query: "SELECT 1"},
	)
	down := Downstream(spec, "a")
	if !down["b"] || !down["c"] || down["d"] {
		t.Fatalf("unexpected downstream set: %v", down)
	}
}

func TestDeriveID(t *testing.T) {
	cases := map[string]string{
		"Sales Rollup":      "sales-rollup",
		"  Hello, World!  ": "hello-world",
		"already-slug_1":    "already-slug-1",
		"!!!":               "",
	}
	for in, want := range cases {
		if got := DeriveID(in); got != want {
			t.Errorf("DeriveID(%q)=%q want %q", in, got, want)
		}
	}
}
