package cas

import (
	"bytes"
	"io"
	"os"
	"path/filepath"
	"testing"
)

func newTestStore(t *testing.T) *Store {
	t.Helper()
	s, err := New(t.TempDir())
	if err != nil {
		t.Fatalf("New: %v", err)
	}
	return s
}

func TestPutAndGetRoundTrip(t *testing.T) {
	s := newTestStore(t)
	data := []byte("hello granary")
	hash, err := s.Put(data)
	if err != nil {
		t.Fatalf("Put: %v", err)
	}
	if hash != HashOf(data) {
		t.Fatalf("Put returned %s, want %s", hash, HashOf(data))
	}
	rc, err := s.Get(hash)
	if err != nil {
		t.Fatalf("Get: %v", err)
	}
	defer rc.Close()
	got, err := io.ReadAll(rc)
	if err != nil {
		t.Fatalf("ReadAll: %v", err)
	}
	if !bytes.Equal(got, data) {
		t.Fatalf("round-trip mismatch: got %q want %q", got, data)
	}
}

func TestPutIsIdempotent(t *testing.T) {
	s := newTestStore(t)
	data := []byte("dedup me")
	h1, err := s.Put(data)
	if err != nil {
		t.Fatalf("Put 1: %v", err)
	}
	h2, err := s.Put(data)
	if err != nil {
		t.Fatalf("Put 2: %v", err)
	}
	if h1 != h2 {
		t.Fatalf("same content gave different hashes %s %s", h1, h2)
	}
	// Only one on-disk copy.
	entries, err := os.ReadDir(s.root)
	if err != nil {
		t.Fatalf("ReadDir: %v", err)
	}
	count := 0
	for _, e := range entries {
		if e.IsDir() {
			sub, _ := os.ReadDir(filepath.Join(s.root, e.Name()))
			count += len(sub)
		}
	}
	// Fresh temp dir: root has one shard dir with one blob.
	if count != 1 {
		t.Fatalf("expected 1 blob on disk, found %d", count)
	}
}

func TestPutFileVerifiesHashOnWrite(t *testing.T) {
	s := newTestStore(t)
	data := []byte("mismatch expected")
	wrong := HashOf([]byte("something else"))
	if err := s.PutFile(wrong, bytes.NewReader(data)); err == nil {
		t.Fatal("PutFile with wrong hash should error")
	}
}

func TestGetVerifiesHashOnRead(t *testing.T) {
	s := newTestStore(t)
	data := []byte("tamper me")
	hash, err := s.Put(data)
	if err != nil {
		t.Fatalf("Put: %v", err)
	}
	// Corrupt the blob on disk.
	path, _ := s.pathFor(hash)
	if err := os.WriteFile(path, []byte("corrupted"), 0o644); err != nil {
		t.Fatalf("corrupt: %v", err)
	}
	rc, err := s.Get(hash)
	if err != nil {
		t.Fatalf("Get: %v", err)
	}
	defer rc.Close()
	if _, err := io.ReadAll(rc); err == nil {
		t.Fatal("expected integrity error on corrupted blob")
	}
}

func TestHas(t *testing.T) {
	s := newTestStore(t)
	h, _ := s.Put([]byte("exists"))
	ok, err := s.Has(h)
	if err != nil || !ok {
		t.Fatalf("Has(existing)=%v,%v want true,nil", ok, err)
	}
	ok, err = s.Has(HashOf([]byte("nope")))
	if err != nil || ok {
		t.Fatalf("Has(missing)=%v,%v want false,nil", ok, err)
	}
}

func TestInvalidHashRejected(t *testing.T) {
	s := newTestStore(t)
	path, err := s.pathFor("short")
	if path != "" || err == nil {
		t.Fatalf("pathFor(short) = %q,%v want error", path, err)
	}
}
