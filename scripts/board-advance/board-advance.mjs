// Moves a deploy's cards on the Cablan Tasks board (design:
// docs/superpowers/specs/2026-12-19-deploys-update-board-design.md). Reads commit messages on stdin:
// the deployed commit's history, a NUL, then the commits on main not in it yet (`make board-advance`
// feeds it `git log <sha>` and `git log <sha>..origin/main`), and GH_TOKEN from the environment: a token that may write to the project, since GitHub's own
// workflow token can't write to a project owned by a user account.
//
//   node board-advance.mjs --owner <login> --project <n> --repo <owner/name> --from <column> --to <column> [--dry-run]
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { chooseMoves, issueNumbers, resolveOption, splitHistory } from './advance.mjs';

const { values: args } = parseArgs({
  options: {
    owner: { type: 'string' },
    project: { type: 'string' },
    repo: { type: 'string' },
    from: { type: 'string' },
    to: { type: 'string' },
    'dry-run': { type: 'boolean', default: false },
  },
});

const ITEMS = `query($owner: String!, $number: Int!, $cursor: String) {
  user(login: $owner) {
    projectV2(number: $number) {
      id
      field(name: "Status") { ... on ProjectV2SingleSelectField { id options { id name } } }
      items(first: 100, after: $cursor) {
        pageInfo { hasNextPage endCursor }
        nodes {
          id
          fieldValueByName(name: "Status") { ... on ProjectV2ItemFieldSingleSelectValue { name } }
          content { __typename ... on Issue { number repository { nameWithOwner } } }
        }
      }
    }
  }
}`;

const MOVE = `mutation($project: ID!, $item: ID!, $field: ID!, $option: String!) {
  updateProjectV2ItemFieldValue(input: { projectId: $project, itemId: $item, fieldId: $field, value: { singleSelectOptionId: $option } }) {
    projectV2Item { id }
  }
}`;

async function graphql(token, query, variables) {
  const response = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', 'User-Agent': 'cablan-board-advance' },
    body: JSON.stringify({ query, variables }),
  });
  if (!response.ok) throw new Error(`GitHub answered ${response.status} ${response.statusText}`);
  const body = await response.json();
  if (body.errors?.length) throw new Error(body.errors.map((e) => e.message).join('; '));
  return body.data;
}

async function readBoard(token, owner, number) {
  const items = [];
  let cursor = null;
  let project;
  do {
    project = (await graphql(token, ITEMS, { owner, number, cursor })).user?.projectV2;
    if (!project) throw new Error(`No project ${number} owned by ${owner}`);
    if (!project.field) throw new Error('The board has no Status field');
    for (const node of project.items.nodes) {
      const issue = node.content?.__typename === 'Issue' ? node.content : null;
      items.push({
        id: node.id,
        status: node.fieldValueByName?.name ?? null,
        number: issue?.number ?? null,
        repo: issue?.repository.nameWithOwner ?? null,
      });
    }
    cursor = project.items.pageInfo.hasNextPage ? project.items.pageInfo.endCursor : null;
  } while (cursor);
  return { projectId: project.id, fieldId: project.field.id, options: project.field.options, items };
}

async function main() {
  const token = process.env.GH_TOKEN;
  if (!token) {
    console.log('::warning::PROJECT_BOARD_TOKEN is not set; the board was not updated');
    return;
  }
  for (const name of ['owner', 'project', 'repo', 'from', 'to']) if (!args[name]) throw new Error(`--${name} is required`);
  const { from, to } = args;

  const history = splitHistory(readFileSync(0, 'utf8'));
  const issues = issueNumbers(history.deployed);
  const pending = issueNumbers(history.pending);
  const board = await readBoard(token, args.owner, Number(args.project));
  resolveOption(board.options, from);
  const toOption = resolveOption(board.options, to);
  const { move, waiting, unmatched } = chooseMoves(board.items, { from, repo: args.repo, issues, pending });

  for (const item of move) {
    if (args['dry-run']) {
      console.log(`Would move #${item.number} from ${from} to ${to}`);
      continue;
    }
    await graphql(token, MOVE, { project: board.projectId, item: item.id, field: board.fieldId, option: toOption });
    console.log(`Moved #${item.number} from ${from} to ${to}`);
  }
  for (const item of waiting) console.log(`::warning::#${item.number} stays in ${from}: main has newer commits naming it that this deploy doesn't contain`);
  for (const item of unmatched) console.log(`::warning::#${item.number} is in ${from} but no commit in this deploy names it`);
  if (!move.length) console.log(`No card in ${from} is in this deploy`);
}

main().catch((error) => {
  console.log(`::error::${error.message}`);
  process.exit(1);
});
