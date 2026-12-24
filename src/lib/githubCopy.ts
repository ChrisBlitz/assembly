/**
 * The "We read / We never" disclosure on the GitHub setup step. It must describe only what the website can really do right now:
 * counts of merged pull requests and commits are read only when team activity sync is available, and the pull request you link in a
 * check-in is read only when checking is available. Each row pairs something we read with something we never do.
 */
export function githubReadRows(can: { verify: boolean; sync: boolean }): [read: string, never: string][] {
  const second = can.sync
    ? 'Merged pull request and commit counts (public repos)'
    : can.verify
      ? 'The pull request or commit you link in a check-in, to see who wrote it'
      : 'Nothing else yet';
  return [
    ['Your username and public profile', 'Write to your repositories'],
    [second, 'Read private code'],
    ['Repository links you attach to contributions', 'Post on your behalf'],
  ];
}
