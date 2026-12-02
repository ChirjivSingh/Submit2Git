# Privacy Policy for submit2git

**Last updated:** December 2, 2026

submit2git is a browser extension that saves your LeetCode solutions to your own GitHub repository when you click **Save & Commit**.

## What the extension accesses and stores

- **GitHub access token:** obtained through GitHub OAuth when you click **Connect GitHub**. The token is stored only in your browser's local storage and is used only to call the GitHub API on your behalf. It is never sent to any other server.
- **Repository choice:** the name of the repository you select is stored locally in your browser.
- **Problem data:** when you click **Save & Commit**, the extension reads the problem number, title, difficulty, language, topic tags, and the code currently in the LeetCode editor, and sends that code to GitHub to create or update a file in your chosen repository.

## What the extension does NOT do

- It does not collect, sell, or share your data with any third party.
- It has no server, no analytics, and no tracking.
- It does not run automatically: nothing is read or sent until you click **Save & Commit**.
- It only writes to the single repository you choose.

## Data retention

All stored data (token, repository choice) stays in your browser. You can remove it at any time by disconnecting GitHub in the extension or uninstalling the extension. Revoking the token in your GitHub settings also ends its access immediately.

## Changes

If this policy changes, the updated version will be posted here.

## Contact

Raise an issue at https://github.com/ChirjivSingh/Submit2Git
