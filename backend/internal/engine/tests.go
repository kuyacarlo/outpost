package engine

import (
	"database/sql"
	"fmt"
	"regexp"
	"strings"
)

// TestResult is the outcome of one sanity-check assertion on a task's
// materialized output table.
type TestResult struct {
	Name       string `json:"name"`
	Status     string `json:"status"`
	Violations int64  `json:"violations"`
	Detail     string `json:"detail,omitempty"`
}

var (
	reNotNull  = regexp.MustCompile(`^not_null\(\s*([A-Za-z_][\w.]*)\s*\)$`)
	reUnique   = regexp.MustCompile(`^unique\(\s*([A-Za-z_][\w.]*)\s*\)$`)
	reRowCount = regexp.MustCompile(`^row_count\s*(>=|<=|!=|=|>|<)\s*(-?\d+)$`)
	reCompare  = regexp.MustCompile(`^([A-Za-z_][\w.]*)\s*(>=|<=|!=|=|>|<)\s*('([^']|'')*'|-?\d+(?:\.\d+)?)$`)
)

func quoteIdent(s string) string {
	return `"` + strings.ReplaceAll(s, `"`, `""`) + `"`
}

// RunTests evaluates sanity-check assertions against a materialized table.
// Supported forms: not_null(col), unique(col), row_count <op> N, and
// col <op> literal where literal is a number or single-quoted string.
func RunTests(db *sql.DB, table string, assertions []string) ([]TestResult, error) {
	results := make([]TestResult, 0, len(assertions))
	for _, raw := range assertions {
		assertion := strings.TrimSpace(raw)
		res := TestResult{Name: assertion, Status: "passed"}
		var query string

		switch {
		case reNotNull.MatchString(assertion):
			col := reNotNull.FindStringSubmatch(assertion)[1]
			query = fmt.Sprintf("SELECT COUNT(*) FROM %s WHERE %s IS NULL", quoteIdent(table), quoteIdent(col))
		case reUnique.MatchString(assertion):
			col := reUnique.FindStringSubmatch(assertion)[1]
			query = fmt.Sprintf("SELECT COUNT(*) - COUNT(DISTINCT %s) FROM %s", quoteIdent(col), quoteIdent(table))
		case reRowCount.MatchString(assertion):
			m := reRowCount.FindStringSubmatch(assertion)
			op, lit := m[1], m[2]
			var n int64
			if _, err := fmt.Sscanf(lit, "%d", &n); err != nil {
				res.Status, res.Detail = "error", err.Error()
				results = append(results, res)
				continue
			}
			var count int64
			if err := db.QueryRow(fmt.Sprintf("SELECT COUNT(*) FROM %s", quoteIdent(table))).Scan(&count); err != nil {
				return nil, fmt.Errorf("test %q: %w", assertion, err)
			}
			ok, err := compareInts(count, op, n)
			if err != nil {
				res.Status, res.Detail = "error", err.Error()
			} else if !ok {
				res.Status = "failed"
				res.Violations = abs64(count - n)
				res.Detail = fmt.Sprintf("row_count %d %s %d", count, op, n)
			}
			results = append(results, res)
			continue
		case reCompare.MatchString(assertion):
			m := reCompare.FindStringSubmatch(assertion)
			col, op, lit := m[1], m[2], m[3]
			if strings.HasPrefix(lit, "'") {
				lit = strings.ReplaceAll(strings.Trim(lit, "'"), "''", "'")
				lit = `'` + strings.ReplaceAll(lit, `'`, `''`) + `'`
			}
			query = fmt.Sprintf(
				"SELECT COUNT(*) FROM %s WHERE %s IS NULL OR NOT (%s %s %s)",
				quoteIdent(table), quoteIdent(col), quoteIdent(col), op, lit)
		default:
			res.Status, res.Detail = "error", "unrecognized assertion"
			results = append(results, res)
			continue
		}

		var violations int64
		if err := db.QueryRow(query).Scan(&violations); err != nil {
			return nil, fmt.Errorf("test %q: %w", assertion, err)
		}
		if violations > 0 {
			res.Status = "failed"
			res.Violations = violations
			res.Detail = fmt.Sprintf("%d violating rows", violations)
		}
		results = append(results, res)
	}
	return results, nil
}

func compareInts(a int64, op string, b int64) (bool, error) {
	switch op {
	case ">=":
		return a >= b, nil
	case "<=":
		return a <= b, nil
	case "!=":
		return a != b, nil
	case "=":
		return a == b, nil
	case ">":
		return a > b, nil
	case "<":
		return a < b, nil
	}
	return false, fmt.Errorf("unknown operator %q", op)
}

func abs64(v int64) int64 {
	if v < 0 {
		return -v
	}
	return v
}

// FailedTests returns a summary error string when any result failed.
func FailedTests(results []TestResult) string {
	var parts []string
	for _, r := range results {
		if r.Status != "passed" {
			parts = append(parts, fmt.Sprintf("%s (%s)", r.Name, r.Detail))
		}
	}
	if len(parts) == 0 {
		return ""
	}
	return "sanity check failed: " + strings.Join(parts, "; ")
}
