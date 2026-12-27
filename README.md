# Warehoused web

Interactive 3D warehouse dashboard. Every figure and every moving vehicle comes from the [Warehoused API](https://github.com/warehoused/warehoused-api).

![A warehouse yard with trucks at the docks](docs/yard.png)

## Run the demo

You need Node 24 and pnpm 9. No database or Docker is required. Clone three repositories side by side:

```sh
git clone https://github.com/warehoused/warehoused-api
git clone https://github.com/warehoused/warehoused-simulator
git clone https://github.com/warehoused/warehoused-web
```

Run `pnpm install` in each one, then in `warehoused-web`:

```sh
pnpm demo
```

It prints the address and the generated passwords for four accounts: admin, manager, operator (two sites only) and viewer. `pnpm demo --fresh` starts over with new data and passwords. `API_PORT` and `WEB_PORT` change the ports.

### With Docker

```sh
node scripts/compose-env.mjs
docker compose up --build
```

Then open http://localhost:8080. Read the passwords with `docker compose exec api cat /data/demo-credentials.json`.

## Controls

| Input | Action |
|---|---|
| Drag / right-drag / scroll | Pan / rotate / zoom |
| Click | Select a truck, forklift, pallet, bay or building |
| `/` | Search |
| `1` to `5`, `0` | Open a site, or the whole network |
| `F` | Follow the selected vehicle |
| `H`, `Esc` | Whole site, clear selection |

Managers can click the **Live** clock to pause, speed up, cause an incident or restore the demo data.

## Structure

- `src/state`: live socket, entity store, and `motion`, which keeps vehicle positions outside React
- `src/scene`: the 3D world, camera and selection
- `src/panels`: the dashboard
- `e2e`: browser tests against a real API and simulator

## Work on it

`pnpm check` runs lint, tests and the build. `pnpm e2e` runs the browser tests with your installed Chrome. To use local copies of the shared packages, build them and run `pnpm link:local`.

## The five repositories

| Repository | Purpose |
|---|---|
| [warehoused-contracts](https://github.com/warehoused/warehoused-contracts) | Schemas, events and site layout |
| [warehoused-ui](https://github.com/warehoused/warehoused-ui) | Components and 3D models |
| [warehoused-api](https://github.com/warehoused/warehoused-api) | REST, WebSocket and device API |
| [warehoused-simulator](https://github.com/warehoused/warehoused-simulator) | Yard simulator |
| warehoused-web | This dashboard |
