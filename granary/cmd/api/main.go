package main

import (
	"database/sql"
	"log"
	"net/http"
	"os"

	_ "github.com/jackc/pgx/v5/stdlib"
	"github.com/kuyacarlo/granary/internal/api"
	"github.com/kuyacarlo/granary/internal/cas"
	"github.com/kuyacarlo/granary/internal/dataset"
	"github.com/kuyacarlo/granary/internal/jobs"
	"github.com/kuyacarlo/granary/internal/store/postgres"
)

func main() {
	dsn := os.Getenv("GRANARY_DATABASE_URL")
	if dsn == "" {
		dsn = "postgres://granary:granary@localhost:5432/granary?sslmode=disable"
	}
	objectsDir := os.Getenv("GRANARY_OBJECTS_DIR")
	if objectsDir == "" {
		objectsDir = "/data/objects"
	}

	db, err := sql.Open("pgx", dsn)
	if err != nil {
		log.Fatalf("open db: %v", err)
	}
	if err := db.Ping(); err != nil {
		log.Fatalf("ping db (is postgres up?): %v", err)
	}

	blobs, err := cas.New(objectsDir)
	if err != nil {
		log.Fatalf("cas: %v", err)
	}
	// dataset.Store expects BlobStore with Get([]byte); wrap cas.
	datasetSvc := dataset.New(blobAdapter{blobs: blobs}, postgres.NewDatasetStore(db))
	jobStore := postgres.NewJobStore(db)
	jobSvc := jobs.NewService(jobStore)

	handler := api.New(datasetSvc, jobSvc).Routes()

	addr := os.Getenv("GRANARY_ADDR")
	if addr == "" {
		addr = ":8080"
	}
	log.Printf("granary api listening on %s", addr)
	if err := http.ListenAndServe(addr, handler); err != nil {
		log.Fatalf("serve: %v", err)
	}
}

// blobAdapter adapts cas.Store to the dataset.BlobStore interface.
type blobAdapter struct {
	blobs *cas.Store
}

func (b blobAdapter) Put(data []byte) (string, error) { return b.blobs.Put(data) }

func (b blobAdapter) Get(hash string) ([]byte, error) {
	rc, err := b.blobs.Get(hash)
	if err != nil {
		return nil, err
	}
	defer rc.Close()
	var out []byte
	buf := make([]byte, 32*1024)
	for {
		n, err := rc.Read(buf)
		out = append(out, buf[:n]...)
		if err != nil {
			break
		}
	}
	return out, nil
}
