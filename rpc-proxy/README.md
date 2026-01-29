# RPC rotation proxy (Polygon)

Petit proxy HTTP qui reçoit les requêtes JSON-RPC et les répartit entre plusieurs RPC Polygon (rotation). En cas de **429** ou **5xx** ou **timeout**, il essaie le RPC suivant jusqu'à en avoir un qui répond.

Graph-node ne supporte qu'**une** URL RPC par chaîne. En pointant graph-node vers ce proxy (`http://127.0.0.1:8545`), toutes les requêtes passent par le proxy, qui les envoie à tour de rôle (ou en fallback) vers tes RPC.

## Prérequis

- **Node.js** + **Yarn** (même stack que le projet) pour la version TypeScript.
- Optionnel : Go 1.21+ si tu préfères le binaire Go.

## Configuration

Variable d'environnement **`POLYGON_RPC_URLS`** : liste d'URLs séparées par des **virgules** (sans espaces autour des URLs, ou avec espaces ils sont ignorés).

Exemple dans `.env` à la racine de `polymarket-subgraph` :

```bash
POLYGON_RPC_URLS=https://1rpc.io/matic,https://polygon.lava.build,https://poly.api.pocket.network,https://go.getblock.io/02667b699f05444ab2c64f9bff28f027,https://polygon.rpc.subquery.network/public,https://polygon.drpc.org,https://rpc.ankr.com/polygon/4f26a6e31f12cfdac802ce8820e44d5a1ed7f9c046c514a823cc12e251623263
```

Ou en une ligne avec retours à la ligne (les virgules séparent les URLs) :

```bash
export POLYGON_RPC_URLS="https://1rpc.io/matic,https://polygon.lava.build,..."
```

## Lancer le proxy (TypeScript — recommandé)

À la **racine du repo** polymarket-subgraph :

```bash
export POLYGON_RPC_URLS="https://1rpc.io/matic,https://polygon.lava.build,..."
yarn rpc-proxy
```

Variables optionnelles : **`PORT`** (défaut `8545`), **`RPC_PROXY_TIMEOUT_MS`** (défaut `30000`).

## Lancer le proxy (Go — optionnel)

```bash
cd polymarket-subgraph/rpc-proxy
go build -o rpc-proxy .
export POLYGON_RPC_URLS="https://1rpc.io/matic,..."
./rpc-proxy -port 8545
```

Options : **`-port`** (défaut `8545`), **`-timeout`** (ex. `-timeout 60s`).

## Utilisation avec graph-node

1. Démarrer le proxy **avant** graph-node (même machine, ex. `127.0.0.1:8545`).
2. Dans **polymarket-subgraph/.env** (ou dans le `docker-compose` / env de graph-node), mettre **une seule** URL : celle du proxy :

   ```bash
   MATIC_RPC_URL=http://127.0.0.1:8545
   ```

3. Démarrer graph-node comme d'habitude. Il enverra tout le trafic Polygon au proxy, qui fera la rotation entre tes RPC.

Si graph-node est dans Docker avec `network_mode: host`, `127.0.0.1:8545` sur l'hôte suffit. Si graph-node est dans un conteneur sans mode host, utilise l'IP de l'hôte ou le nom du service si le proxy est aussi dans le même compose.

## Test rapide

```bash
curl -X POST http://127.0.0.1:8545 \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","method":"eth_blockNumber","params":[],"id":1}'
```

Tu dois recevoir un JSON avec `result` (numéro de bloc hex).
