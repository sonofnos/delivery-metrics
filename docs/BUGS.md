# Bugs and sharp edges found while building it

## The report said "0 of 72 deployments caused an incident" with no incident list

Found by running it on a repo with 72 tags and no incident file. The change failure rate itself was correctly "no data", but the line printed beside it said 0 of 72, which reads as good news. The count is now only printed when the rate is known.

## Tags that are not one line of releases give nonsense lead times

Found by running it on a large open source repo (horilla). Median lead time came out at 459 days over 6,340 commits. The tool works out each deployment's commits from the order of tag times, and that repo has tags on several branches, so some deployments claimed years of history.

I already knew this was a limit and had written it down, but a sentence in a doc does not stop someone reading a wrong number. The report now warns when any commit waited more than 90 days, and says to check the tags before trusting lead time. On that repo the warning fires on 5,235 commits. I did not try to fix the underlying problem, which needs the commit graph and a decision about what a deployment owns on a branch.

## Mutation run: four survivors

I broke the code in 39 places and checked that a test failed each time. Four survived.

- Sorting deployments by name instead of time. My test used tags `v10` and `v9`, and alphabetically `v10` comes before `v9`, so name order and time order agreed and the test proved nothing. Rewritten so the two orders differ.
- The start of the window being exclusive instead of inclusive. I tested the middle of the window and never the edge. Added a test for a deployment exactly at the start and exactly at the end.
- The "few deployments" warning threshold moving from 5 to 4. I tested 3 and 5 but not 4. Added 4.
- A check that refuses refs starting with a dash. The mutation changed nothing observable because `git rev-parse --end-of-options` already protects against it. I removed my check and kept git's.

After the 90 day warning was added I ran two more mutations on it (making the limit inclusive, and making it huge). Both failed a test.
