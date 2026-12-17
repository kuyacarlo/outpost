package domain

import "time"

type Role string

const (
	RoleOwner  Role = "owner"
	RoleMember Role = "member"
	RoleViewer Role = "viewer"
)

type Visibility string

const (
	VisibilityPrivate Visibility = "private"
	VisibilityOrg     Visibility = "org"
	VisibilityPublic  Visibility = "public"
)

type User struct {
	ID           string    `json:"id"`
	Email        string    `json:"email"`
	PasswordHash string    `json:"-"`
	DisplayName  string    `json:"displayName"`
	CreatedAt    time.Time `json:"createdAt"`
}

type Org struct {
	ID        string    `json:"id"`
	Name      string    `json:"name"`
	Slug      string    `json:"slug"`
	CreatedAt time.Time `json:"createdAt"`
}

type Membership struct {
	OrgID  string `json:"orgId"`
	UserID string `json:"userId"`
	Role   Role   `json:"role"`
}

type Dataset struct {
	ID          string     `json:"id"`
	OrgID       string     `json:"orgId"`
	Name        string     `json:"name"`
	Slug        string     `json:"slug"`
	Description string     `json:"description"`
	Visibility  Visibility `json:"visibility"`
	CreatedAt   time.Time  `json:"createdAt"`
	LatestSeq   int        `json:"latestSeq"`
}

// Manifest is the content-addressed index of a dataset version's files.
// It is itself stored as a CAS blob so identical versions dedup to one
// manifest blob.
type Manifest struct {
	Entries []ManifestEntry `json:"entries"`
}

type ManifestEntry struct {
	Path string `json:"path"`
	Hash string `json:"hash"` // CAS blob hash
	Size int64  `json:"size"`
}

// DatasetVersion is one immutable version of a dataset. Version numbers are
// sequential within a dataset; lineage is captured via producedByRunID.
type DatasetVersion struct {
	ID              string    `json:"id"`
	DatasetID       string    `json:"datasetId"`
	Seq             int       `json:"seq"`
	Message         string    `json:"message"`
	AuthorID        string    `json:"authorId"`
	Tags            []string  `json:"tags"`
	ManifestHash    string    `json:"manifestHash"` // CAS blob of Manifest
	ParentVersionID string    `json:"parentVersionId"`
	ProducedByRunID string    `json:"producedByRunId"`
	CreatedAt       time.Time `json:"createdAt"`
}

// Lineage links a dataset version to its producing run and its inputs.
type Lineage struct {
	VersionID  string   `json:"versionId"`
	Seq        int      `json:"seq"`
	ProducedBy string   `json:"producedBy"` // run id, if produced by a run
	Consumes   []string `json:"consumes"`   // dataset version ids consumed by that run
}
