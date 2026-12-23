# Greenlight

Finance-related jobs at entertainment companies, ranked for one person. Each morning it reads 42 companies' own careers sites. Your friend opens a link; there's nothing to install and no account to make.

## Try it on this Mac
Double-click **Start Greenlight.command**.

## Put it online for your friend (once, free)
1. Create a **public** GitHub repository. It holds only this code and public job postings, never anything your friend enters.
2. Push this folder to its `main` branch.
3. In the repository, open **Settings → Pages** and set **Source** to **GitHub Actions**.
4. Open **Actions → Update jobs → Run workflow**. The link appears when it finishes.

It then updates itself every morning. If a run fails, GitHub emails you and yesterday's list stays up. GitHub may pause the schedule after 60 days without changes to the code; it emails first, and one click in **Actions** turns it back on.

## What's private
Preferences, résumé, notes and applications are saved in your friend's browser and never sent anywhere. The catch: they don't sync between devices, and clearing browser data erases them. Safari can also clear them after about a week without a visit, unless the site is added to the Dock or Home Screen. **Preferences → Download a backup** covers all of these.

## Changing the companies
Edit `companies.json`. `"star": true` makes a company a priority by default. For a careers page that isn't on a known hiring system, use:

    {"name": "Example", "group": "Music & audio", "ats": "page", "url": "https://example.com/careers", "link": "/jobs/"}

`link` is text found in every job link on that page. If the page can't be read directly, Firecrawl is tried automatically. It works without a key in small amounts; to raise the limit, add your own key as a repository secret named `FIRECRAWL_API_KEY`.

`npm run sweep -- Netflix Fox` checks just those companies. `npm test` runs the tests.

## Morning report
Claude Duet can read the new jobs each day and report the best ones. The message to paste is in [DUET.md](DUET.md).

## Keeping every company fresh
GitHub checks most companies every morning. Nine use Workday, which refuses GitHub: Warner Bros. Discovery, Fox, Pixar, AMC Networks, CAA, Universal Music, Warner Music, iHeartMedia and Live Nation. A Claude cloud task runs `sweep/workday.sh` earlier each morning to read those, and GitHub adds them when it publishes. If the cloud task ever stops, double-click `Refresh Greenlight.command` at least once a week. After 7 days without either, their jobs drop off the site.
