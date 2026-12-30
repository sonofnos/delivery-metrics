# Inputs

The tool reads three things. Only the repository is needed to get a report, the other two add the numbers that need people to have written something down.

## Deployments, from git

By default every tag that matches `--tags` (default `v*`) is a deployment. An annotated tag is dated when the tag was made. A lightweight tag is dated by its commit. If your pipeline creates the tag when it deploys, that is your deploy time. If a human tags after the fact, the numbers are only as honest as that habit.

If you do not tag, give a file instead with `--deployments`:

```json
[
  { "name": "api 2026-02-11", "at": "2026-02-11T09:30:00Z", "ref": "3f2a9c1" },
  { "name": "api 2026-02-14", "at": "2026-02-14T16:05:00Z", "ref": "main~4" }
]
```

`ref` is anything git can turn into a commit. A ref that is not in the repository is reported as a problem and left out, it does not stop the run.

Deployments are put in order by time, and the commits for each one are the commits in it that were not in the one before. That works for a single line of releases. It gets muddy if you tag hotfixes on a side branch, because a hotfix that goes out before the release it branched from will own commits it did not really ship. I would rather say that here than hide it.

## Incidents

A JSON array. This is the one input somebody has to keep up by hand, and the tool does not guess.

```json
[
  { "id": "INC-101", "startedAt": "2026-02-11T01:10:00Z", "resolvedAt": "2026-02-11T03:40:00Z", "causedBy": "v1.4.0" },
  { "id": "INC-102", "startedAt": "2026-02-19T14:00:00Z", "resolvedAt": null }
]
```

`causedBy` is the name of the deployment that caused it, found in the incident review. An incident without it still counts towards recovery time but cannot count towards the change failure rate, and the report says how many of those there are.

If you do not pass an incident file at all, change failure rate and recovery time come out as "no data". An empty file `[]` means nothing broke. Those two are very different statements and the tool keeps them apart.

## Pull requests

The output of the GitHub CLI, unchanged:

```
gh pr list --state all --limit 500 \
  --json number,state,author,createdAt,mergedAt,additions,deletions,reviews > prs.json
```

`gh pr list` stops at 30 by default, so pass `--limit` or the window will look emptier than it is. Pending reviews have no submission time and are ignored. Pull requests from bots, and reviews by bots, are left out of the numbers.

I checked the shape against a real export from a public repository, and a trimmed copy of it is in `test/fixtures/gh-prs.json`.
