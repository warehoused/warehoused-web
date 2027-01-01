# Warehoused web

Interactive 3D warehouse dashboard. Every figure and every moving vehicle comes from the [Warehoused API](https://github.com/warehoused/warehoused-api).

![A warehouse yard with trucks at the docks](docs/yard.png)

Press `I` to look inside a building. Every rack position on screen is a position in the database.

![Inside a building: racks in dry, cooler and frozen areas](docs/inside.png)

- **Temperature areas:** each building has dry, cooler and frozen aisles. Products are only stored in a matching area
- **Receiving:** deliveries are unloaded, counted and put away. Shortages, overages, damaged and missing pallets wait for a decision
- **Loading:** goods are picked to a lane first, and the truck is called when they are ready
- **Movements:** every pallet and position has a history of what moved, when, why and by whom
- **Cycle counts:** fast-moving positions are counted more often, and anyone may ask for a count. The counter does not see the expected number. Small differences are corrected, large ones need a second count and a manager
- **Case picking:** some orders need loose cases. Pallet jacks collect them from ground-level pick faces, which are refilled before they run out
- **Damage and expiry:** the earliest expiry ships first. Damaged and expired goods are blocked at once, taken to quarantine, and released, returned or written off
- **Aisle setup:** managers change the area, levels, preferred products or close an aisle. Changes that would strand stock are refused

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

The sign-in page lists four accounts with generated passwords: viewer, operator (two sites only), manager and admin. `pnpm demo --fresh` starts over with new data and passwords. `API_PORT` and `WEB_PORT` change the ports.

### With Docker

```sh
node scripts/compose-env.mjs
docker compose up --build
```

Then open http://localhost:8080.

### Host it

`docker-compose.hosted.yml` runs the demo behind an HTTPS proxy you already have. It publishes no ports, limits memory and CPU, and restores the demo data every 24 hours.

In Dokploy:

1. Create a Compose service from this repository with the compose path `./docker-compose.hosted.yml`
2. Set `DEMO_HOST`, `POSTGRES_PASSWORD` and `JWT_SECRET` in its environment. Use long random values for the last two, letters and digits only
3. Add your domain to the `web` service, port 8080, with HTTPS
4. Deploy

The sign-in page shows all four accounts to every visitor, and they share one yard. Visitors cannot lock accounts or change device keys, and their changes are undone at the next reset. To hide the accounts, set `DEMO_PUBLIC_ACCOUNTS=false` and read them in the `api` container: `cat /data/demo-credentials.json`. Run one `api` container only.

## Controls

| Input | Action |
|---|---|
| Drag / right-drag / scroll | Pan / rotate / zoom |
| Click | Select a truck, forklift, pallet, bay or building |
| `/` | Search |
| `1` to `5`, `0` | Open a site, or the whole network |
| `F` | Follow the selected vehicle |
| `I` | Look inside the building, and back out |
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
