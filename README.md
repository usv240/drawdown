# Drawdown

An Atlassian Forge app for Jira and Jira Service Management. It gives an E-Rate consultant firm its whole book of funded requests as Jira work, sorted by what expires first, and turns district bills into invoice lines laid out for USAC's EPC portal. Drawdown prepares and reminds; a person files in EPC.

Built for Codegeist 2026.

- Site: https://usv240.github.io/drawdown/
- Testing guide, with the install link: [TESTING.md](TESTING.md)
- Write-up and evidence: [DEVPOST.md](DEVPOST.md)
- Privacy: https://usv240.github.io/drawdown/#privacy
- Questions and problems: https://github.com/usv240/drawdown/issues

## What is here

| Folder | What it holds |
|---|---|
| `app/` | The Forge app: source, tests and manifest. See [app/README.md](app/README.md). |
| `measure/` | Scripts that re-run the published figures against USAC's public data, and `mcp-client.mjs`, the plain MCP client (official MCP TypeScript SDK) used for the outside call. |
| `evidence/` | Screenshots from the development site and the clean second site, the outside MCP client transcript, the scripts that pulled the data, and one small data file. |
| `skill/` | [SKILL.md](skill/SKILL.md), which tells an agent how to use Drawdown's four tools. |
| `site/` | The public one-page site. |

## Run the tests

```
cd app
npm install
npm test
```

## Re-run the measurements

The measurement scripts read USAC Open Data pulls that are too large for this repository (about 300 MB). `evidence/pull.py` and `evidence/pull25.py` pull the funded requests into `evidence/data/`, and `evidence/inv.py` pulls the invoice lines. The FY2024 invoice line file that `measure/bear.mjs` reads (`evidence/bear24.json`, 18 MB, USAC dataset `jpiu-tj8h`) is not included. With the data in place:

```
cd app
npm run measure
```

## Data

Everything Drawdown reads is public USAC Open Data. The demo book is one public Texas service center's public record, shown as upcoming deadlines. The sample bill in the screenshots is constructed for testing and labelled as such.
