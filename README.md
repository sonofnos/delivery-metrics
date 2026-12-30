# delivery-metrics

A small command line tool that tells an engineering team how it is shipping. It reads three things: the tags in a git repository, a list of incidents, and an export of pull requests from the GitHub CLI. It prints lead time, deployment frequency, change failure rate, recovery time, pull request cycle time, time to first review, and a few signals about how reviews are shared. It can also check the numbers against targets and fail a pipeline when they slip.

I wrote it because I wanted to own the definitions. Most teams I have seen say they track delivery and then argue about what "lead time" means. Here every number has a definition you can read in the code, a test, and a warning when the data underneath it is too thin to trust.

It has no runtime dependencies. The tests run against real git repositories that they build in a temp directory, with commit times set to exact values, so the arithmetic is checked rather than mocked.

## What it looks like

The shipping half below is read from the tags of one of my older repos (72 release tags). The pull request half is a real `gh pr list` export from the public cli/cli repository, so the two halves are unrelated, I just wanted both to be real data.

```
$ delivery-metrics report --repo ~/wizard --tags '*' --since 3650d --prs prs.json

# Delivery metrics, 2017-01-01 to 2026-12-30

## Shipping

- Deployments: 72 (0.1 a week)
- Lead time for a commit to reach production: median 0.3h, p90 5.3d, over 247 commits
- Change failure rate: no data
- Recovery time, median: no data

## Pull requests

- Merged: 4
- Cycle time, opened to merged, median: 9.4h
- Time to first review from another person, median: 1.9h
- Merged with no review from another person: 0 (0%)
- Oversized: 1 (25%)
- Reviews: 5 from 3 people, the busiest reviewer did 60%
- Stale open pull requests: 0

## Read this before you trust the numbers

- "v1.0.0" is the first deployment, so there is nothing before it to measure lead time from
- no incident list was supplied, so change failure rate and recovery time are unknown, not zero
- only 4 merged pull requests in the window, so these medians are a rough guide
```

## Using it

```
npm install
npm run build

node dist/cli.js report --repo . --tags 'v*' --since 90d \
  --incidents incidents.json --prs prs.json

node dist/cli.js check --repo . --since 90d --incidents incidents.json --prs prs.json \
  --targets examples/targets.json
```

`check` exits 1 if any target is missed, and also if a target has no data behind it. Pass `--allow-no-data` if you want the second case to be fine. The file formats are in [docs/INPUTS.md](docs/INPUTS.md).

## The decisions I made

**Team numbers only.** There is no cycle time per author and no reviewer leaderboard. Once an individual's number is on a screen, people split work to look fast and stop doing the work that does not show up. The one exception is review load, where the report gives the share done by the busiest reviewer but not who it is. I wrote up the thinking in [docs/OPERATING-MODEL.md](docs/OPERATING-MODEL.md).

**No data is not zero.** If you do not give it an incident list, the change failure rate is "no data", not 0%. An empty list means nothing broke. A missing list means I do not know. A tool that prints 0% in both cases would tell a team it is doing better than it is.

**Medians, and a p90, not averages.** One commit that sat for a month would drag a mean around. The median is what a typical change experiences and the p90 shows the tail.

**A misspelt target is an error.** If you write `leadTimeMedianHrsMax` in the targets file, the tool refuses to run. Silently ignoring it would mean a check that never runs while the pipeline stays green.

**Open incidents are shown beside recovery time.** They are left out of the median because they have no end, and that flatters the number, so the count is printed next to it.

**Small samples are called out.** Under five deployments or five merged pull requests, the report says the percentages are a rough guide.

## What it cannot do

- It treats a tag as the moment of deployment. That is true if your pipeline tags when it deploys. If someone tags by hand later, the numbers are only as honest as that habit.
- It works out which commits belong to a deployment from the order of tag times, not from the commit graph. A single line of releases is fine. Hotfix tags on a side branch can claim commits they did not ship. When some commits wait over 90 days, the report warns about it, because that is nearly always the tags and not the team. I found that on a large open source repo, see [docs/BUGS.md](docs/BUGS.md).
- Incidents are a file somebody keeps. The tool does not connect to an incident system, and `causedBy` has to be filled in by a person after the review.
- Pull requests come from `gh pr list`. Nothing else is supported.
- It gives you a snapshot for one window. There is no history, no trend line, no dashboard.
- I have not run it on a company's data. The real data above is a repo of mine and a public export.

## Tests

```
npm test
```

109 tests across seven files. Besides the plain unit tests there are:

- tests that build real git repositories with exact commit and tag times, including merge commits, lightweight and annotated tags, and tags whose names sort differently from their dates;
- a test that parses a trimmed real `gh pr list` export (30 pull requests from cli/cli, with the usernames replaced) and checks the parsed result against a count made straight from the raw JSON;
- tests that run the command line as a separate process and check exit codes.

I also broke the code on purpose, 40 different ways, to see whether the tests notice: dropping a boundary check, swapping `<=` for `<`, ignoring bot reviewers, and so on. The first time round 4 survived. Three were tests that were too loose (one sort test used names that happened to sort the same way as the dates) and one was a safety check that git already made redundant, which I removed. After fixing those, every mutation fails a test. The list is in [docs/BUGS.md](docs/BUGS.md).
