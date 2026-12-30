# How I would use these numbers

The code answers "what do the numbers say". This is the other half, what a person does with them. It is how I would run a team with this report, not a record of a team I have run with it.

## Measure the system, not the people

Every number here is for the team. There is no cycle time per author and no leaderboard of reviewers, and I left them out on purpose. The moment an individual's cycle time is on a screen, people split work into small pieces to look quick, avoid the hard tickets and stop reviewing each other's code because it costs them. The number goes up in value to the person and down in value to everyone else. If one person is struggling, a manager finds that out by reading their pull requests and sitting with them, which is slower than a chart and works.

The one place a person shows up indirectly is review load. If one reviewer does 70 percent of the reviews, that is a bus factor problem and a bottleneck, and it is worth fixing by sharing the load, so the report gives the share but not the name.

## Pick few targets and set them with the team

The example targets file has eleven lines, which is too many to start with. I would begin with three: lead time, change failure rate and time to first review. A team that is hitting those can add more.

I would not hand targets down. If the team sets 48 hours for lead time because that is what they can honestly reach, they will hold each other to it. If I impose 8 hours, they will game it or stop believing the report. The `check` command is for the pipeline to enforce what the team has already agreed to.

## The report is the start of the conversation

A breach is a question, not a verdict. Median lead time doubled this month: did we merge a big migration, was someone out, did review slow down because the team was in a release freeze? The numbers say where to look and the team says why.

Two readings I would be suspicious of:

- A very low change failure rate with a low deployment count. That can mean quality, or it can mean the team is afraid to ship. Frequency and failure rate have to be read together.
- A short recovery time with many open incidents. Open incidents are left out of the median, so a team can look fast while the hard ones sit unresolved. The report prints the open count next to it for that reason.

## Accountability means one named owner per outcome

The thing that makes a delivery date real is one person who owns it and says so early when it slips. The report cannot do that part. What it can do is take away the argument about whether things are slow: if lead time is 9 days, nobody has to defend a feeling.

## Cadence

- Weekly, five minutes in the team meeting: stale pull requests, anything unreviewed, open incidents.
- Monthly, one hour: the full report, what changed and why, and whether any target should move.
- After every incident that reached users: a blameless review that ends with the `causedBy` field filled in, so the failure rate stays honest.

## What this does not tell you

Whether the work was the right work. Whether customers are happier. Whether the team is burning out. Those need conversations and product data, and a delivery report that looks healthy can sit on top of a team that is quietly unhappy.
