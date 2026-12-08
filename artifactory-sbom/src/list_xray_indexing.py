#!/usr/bin/env python3
"""List JFrog Artifactory repositories and whether each is indexed by Xray.

It makes two calls against the JFrog platform:

  1. Artifactory:  GET /artifactory/api/repositories
       -> every configured repository (key, type, package type).
  2. Xray:         GET /xray/api/v1/binMgr/{bin_mgr}/repos
       -> which repositories are configured for indexing.

The two are cross-referenced so each repository is reported as indexed or not.

Auth: a JFrog access token and/or its reference token. Both are accepted as
Bearer credentials (JFrog treats them interchangeably); the access token is
used when present, otherwise the reference token.

Configuration via flags or environment variables:
  --base-url   / JFROG_URL                 e.g. https://acme.jfrog.io
  --token      / JFROG_ACCESS_TOKEN        access token (Bearer)
  --ref-token  / JFROG_REFERENCE_TOKEN     reference token (Bearer fallback)
  --bin-mgr    / JFROG_BINMGR_ID           binary manager id (default: default)
"""

import argparse
import json
import os
import sys

import requests


def parse_args(argv=None):
    p = argparse.ArgumentParser(
        description="List Artifactory repositories and their Xray indexing status."
    )
    p.add_argument(
        "--base-url",
        default=os.environ.get("JFROG_URL"),
        help="JFrog platform base URL, e.g. https://acme.jfrog.io "
        "(env JFROG_URL).",
    )
    p.add_argument(
        "--token",
        default=os.environ.get("JFROG_ACCESS_TOKEN"),
        help="JFrog access token, used as Bearer (env JFROG_ACCESS_TOKEN).",
    )
    p.add_argument(
        "--ref-token",
        dest="ref_token",
        default=os.environ.get("JFROG_REFERENCE_TOKEN"),
        help="JFrog reference token, used as Bearer if --token is absent "
        "(env JFROG_REFERENCE_TOKEN).",
    )
    p.add_argument(
        "--bin-mgr",
        default=os.environ.get("JFROG_BINMGR_ID", "default"),
        help="Xray binary manager id (env JFROG_BINMGR_ID, default: default).",
    )
    p.add_argument(
        "--output",
        choices=["table", "json"],
        default="table",
        help="Output format (default: table).",
    )
    p.add_argument(
        "--timeout",
        type=float,
        default=float(os.environ.get("JFROG_TIMEOUT", "30")),
        help="Per-request timeout in seconds (default: 30).",
    )
    p.add_argument(
        "--insecure",
        action="store_true",
        help="Skip TLS certificate verification.",
    )
    return p.parse_args(argv)


def build_session(token, ref_token, insecure):
    bearer = token or ref_token
    if not bearer:
        sys.exit(
            "error: no credentials. Provide --token / --ref-token "
            "(or JFROG_ACCESS_TOKEN / JFROG_REFERENCE_TOKEN)."
        )
    session = requests.Session()
    session.headers.update(
        {"Authorization": f"Bearer {bearer}", "Accept": "application/json"}
    )
    if insecure:
        session.verify = False
        try:
            import urllib3

            urllib3.disable_warnings(urllib3.exceptions.InsecureRequestWarning)
        except Exception:  # noqa: BLE001 - best effort only
            pass
    return session


def get_json(session, url, timeout):
    try:
        resp = session.get(url, timeout=timeout)
    except requests.RequestException as exc:
        raise RuntimeError(f"request to {url} failed: {exc}") from exc
    if resp.status_code != 200:
        body = resp.text.strip()
        if len(body) > 300:
            body = body[:300] + "..."
        raise RuntimeError(f"GET {url} -> HTTP {resp.status_code}: {body}")
    try:
        return resp.json()
    except ValueError as exc:
        raise RuntimeError(f"GET {url} returned non-JSON body") from exc


def fetch_repositories(session, base_url, timeout):
    """All configured Artifactory repositories."""
    url = f"{base_url}/artifactory/api/repositories"
    data = get_json(session, url, timeout)
    repos = []
    for item in data:
        repos.append(
            {
                "key": item.get("key"),
                "type": item.get("type"),  # LOCAL / REMOTE / VIRTUAL / FEDERATED
                "packageType": item.get("packageType"),
            }
        )
    return repos


def fetch_indexed_repo_names(session, base_url, bin_mgr, timeout):
    """Set of repository names Xray has configured for indexing.

    Returns (indexed_names, ok). ok is False if Xray could not be queried, in
    which case indexing status is reported as 'unknown'.
    """
    url = f"{base_url}/xray/api/v1/binMgr/{bin_mgr}/repos"
    try:
        data = get_json(session, url, timeout)
    except RuntimeError as exc:
        print(f"warning: could not read Xray indexing config: {exc}",
              file=sys.stderr)
        return set(), False
    indexed = data.get("indexed_repos") or []
    names = {r.get("name") for r in indexed if r.get("name")}
    return names, True


def build_report(repos, indexed_names, xray_ok):
    report = []
    for repo in sorted(repos, key=lambda r: (r.get("key") or "").lower()):
        if not xray_ok:
            status = None  # unknown
        else:
            status = repo["key"] in indexed_names
        report.append({**repo, "xray_indexed": status})
    return report


def status_text(value):
    if value is None:
        return "unknown"
    return "yes" if value else "no"


def print_table(report):
    headers = ("REPOSITORY", "TYPE", "PACKAGE", "XRAY INDEXED")
    rows = [
        (
            r["key"] or "",
            r["type"] or "",
            r["packageType"] or "",
            status_text(r["xray_indexed"]),
        )
        for r in report
    ]
    widths = [len(h) for h in headers]
    for row in rows:
        for i, cell in enumerate(row):
            widths[i] = max(widths[i], len(cell))

    def fmt(row):
        return "  ".join(cell.ljust(widths[i]) for i, cell in enumerate(row))

    print(fmt(headers))
    print("  ".join("-" * w for w in widths))
    for row in rows:
        print(fmt(row))

    total = len(report)
    indexed = sum(1 for r in report if r["xray_indexed"] is True)
    unknown = sum(1 for r in report if r["xray_indexed"] is None)
    summary = f"\n{total} repositories, {indexed} indexed in Xray"
    if unknown:
        summary += f", {unknown} unknown (Xray not queried)"
    print(summary)


def main(argv=None):
    args = parse_args(argv)
    if not args.base_url:
        sys.exit("error: --base-url (or JFROG_URL) is required.")
    base_url = args.base_url.rstrip("/")

    session = build_session(args.token, args.ref_token, args.insecure)

    try:
        repos = fetch_repositories(session, base_url, args.timeout)
    except RuntimeError as exc:
        sys.exit(f"error: {exc}")

    indexed_names, xray_ok = fetch_indexed_repo_names(
        session, base_url, args.bin_mgr, args.timeout
    )
    report = build_report(repos, indexed_names, xray_ok)

    if args.output == "json":
        print(json.dumps(report, indent=2))
    else:
        print_table(report)

    return 0


if __name__ == "__main__":
    sys.exit(main())
