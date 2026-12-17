package cas

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"hash"
	"io"
	"os"
	"path/filepath"
)

// Store is a content-addressed blob store. Blobs are immutable, keyed by the
// SHA-256 of their contents, laid out as objects/<2-char-shard>/<full-hash>.
// Read operations verify the hash before returning data.
type Store struct {
	root string
}

func New(root string) (*Store, error) {
	if err := os.MkdirAll(root, 0o755); err != nil {
		return nil, fmt.Errorf("cas: create root %s: %w", root, err)
	}
	return &Store{root: root}, nil
}

// HashOf computes the SHA-256 of the given data (useful for manifests and
// callers that already hold bytes in memory).
func HashOf(data []byte) string {
	sum := sha256.Sum256(data)
	return hex.EncodeToString(sum[:])
}

// pathFor returns the on-disk path for a content hash.
func (s *Store) pathFor(hash string) (string, error) {
	if len(hash) != 64 {
		return "", fmt.Errorf("cas: invalid hash length %d", len(hash))
	}
	shard := hash[:2]
	return filepath.Join(s.root, shard, hash), nil
}

// Put writes data content-addressed. If the blob already exists it is a
// no-op (the data is identical by definition of the hash).
func (s *Store) Put(data []byte) (string, error) {
	hash := HashOf(data)
	if err := s.PutFile(hash, bytes.NewReader(data)); err != nil {
		return "", err
	}
	return hash, nil
}

// PutFile writes a stream content-addressed. The caller supplies the expected
// hash (they must have computed it) — the stream is still verified on write
// and on read.
func (s *Store) PutFile(hash string, r io.Reader) error {
	path, err := s.pathFor(hash)
	if err != nil {
		return err
	}
	if _, err := os.Stat(path); err == nil {
		return nil // already present; identical by construction
	}
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return fmt.Errorf("cas: mkdir: %w", err)
	}
	tmp := path + ".tmp"
	f, err := os.Create(tmp)
	if err != nil {
		return fmt.Errorf("cas: create temp: %w", err)
	}
	defer os.Remove(tmp)

	h := sha256.New()
	if _, err := io.Copy(io.MultiWriter(f, h), r); err != nil {
		f.Close()
		return fmt.Errorf("cas: write: %w", err)
	}
	if err := f.Close(); err != nil {
		return fmt.Errorf("cas: close: %w", err)
	}
	if hex.EncodeToString(h.Sum(nil)) != hash {
		return fmt.Errorf("cas: content hash mismatch for %s", hash)
	}
	if err := os.Rename(tmp, path); err != nil {
		return fmt.Errorf("cas: finalize: %w", err)
	}
	return nil
}

// Get returns a reader over the blob, verifying the hash as it streams.
func (s *Store) Get(hash string) (io.ReadCloser, error) {
	path, err := s.pathFor(hash)
	if err != nil {
		return nil, err
	}
	f, err := os.Open(path)
	if err != nil {
		return nil, fmt.Errorf("cas: open %s: %w", hash, err)
	}
	return &verifiedReader{r: f, want: hash, h: sha256.New()}, nil
}

// Has reports whether a blob exists.
func (s *Store) Has(hash string) (bool, error) {
	path, err := s.pathFor(hash)
	if err != nil {
		return false, err
	}
	_, err = os.Stat(path)
	if os.IsNotExist(err) {
		return false, nil
	}
	return err == nil, err
}

type verifiedReader struct {
	r    io.Reader
	h    hash.Hash
	want string
	done bool
}

func (v *verifiedReader) Read(p []byte) (int, error) {
	n, err := v.r.Read(p)
	if n > 0 {
		v.h.Write(p[:n])
	}
	if err == io.EOF && !v.done {
		v.done = true
		if hex.EncodeToString(v.h.Sum(nil)) != v.want {
			return n, fmt.Errorf("cas: integrity check failed for %s", v.want)
		}
	}
	return n, err
}

func (v *verifiedReader) Close() error {
	if c, ok := v.r.(io.Closer); ok {
		return c.Close()
	}
	return nil
}
