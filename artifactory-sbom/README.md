# artifactory-sbom

Small tool that lists every configured JFrog Artifactory repository and whether
it is enabled for indexing in Xray.

It cross-references two JFrog APIs:

1. `GET /artifactory/api/repositories` — all configured repositories.
2. `GET /xray/api/v1/binMgr/{bin_mgr}/repos` — which are configured for indexing.

## Configuration

Flags or environment variables:

| Flag | Env var | Meaning |
|------|---------|---------|
| `--base-url`  | `JFROG_URL`              | Platform base URL, e.g. `https://acme.jfrog.io` |
| `--token`     | `JFROG_ACCESS_TOKEN`     | Access token (sent as `Bearer`) |
| `--ref-token` | `JFROG_REFERENCE_TOKEN`  | Reference token (Bearer fallback when no access token) |
| `--bin-mgr`   | `JFROG_BINMGR_ID`        | Xray binary manager id (default `default`) |
| `--output`    | —                        | `table` (default) or `json` |
| `--timeout`   | `JFROG_TIMEOUT`          | Per-request timeout, seconds (default 30) |
| `--insecure`  | —                        | Skip TLS verification |

> Access tokens and their reference tokens are both valid `Bearer` credentials
> in JFrog; the access token is used when present, otherwise the reference token.

## Run locally

```bash
pip install -r requirements.txt
python src/list_xray_indexing.py --base-url https://acme.jfrog.io --token "$JFROG_ACCESS_TOKEN"
```

## Run in Docker

```bash
docker build -t artifactory-sbom .

docker run --rm \
  -e JFROG_URL=https://acme.jfrog.io \
  -e JFROG_ACCESS_TOKEN=... \
  -e JFROG_REFERENCE_TOKEN=... \
  artifactory-sbom --output json
```

Flags after the image name are passed straight to the script (the image's
`ENTRYPOINT`), so `docker run ... artifactory-sbom --help` works too.

## Example output

```
REPOSITORY        TYPE    PACKAGE  XRAY INDEXED
----------------  ------  -------  ------------
docker-local      LOCAL   Docker   yes
npm-remote        REMOTE  Npm      no
maven-virtual     VIRTUAL Maven    yes

3 repositories, 2 indexed in Xray
```
