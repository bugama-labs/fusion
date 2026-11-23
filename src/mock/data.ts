// The demo's made-up world for the "How it works" video: an "acme" home with a few
// projects, their files, git state and branches. Nothing here is read from the real disk.

export const HOME = "/Users/demo";
export const CODE = `${HOME}/code`;

export interface MockRepo {
  name: string;
  branch: string;
  ahead: number;
  behind: number;
  /** Changed files: path relative to the repo -> code (M, A, U, D). */
  changes: Record<string, string>;
  /** The files at HEAD, relative to the repo. A path missing here is new. */
  head: Record<string, string>;
  /** Local branches, newest first, with when they last changed. */
  branches: [string, string][];
  remote: [string, string][];
  /** The commits a pull brings in, as `git pull` prints them. */
  incoming?: string[];
}

const cart = `import { useCart } from "../state/cart";
import { formatPrice } from "../lib/money";

export function Cart() {
  const { items, total, remove } = useCart();
  if (items.length === 0) return <p className="empty">Your cart is empty.</p>;

  return (
    <section className="cart">
      <h2>Your cart</h2>
      <ul>
        {items.map((item) => (
          <li key={item.id}>
            <span>{item.name}</span>
            <span>{formatPrice(item.price * item.qty)}</span>
            <button onClick={() => remove(item.id)}>Remove</button>
          </li>
        ))}
      </ul>
      <footer>
        <strong>Total {formatPrice(total)}</strong>
        <button className="checkout">Checkout</button>
      </footer>
    </section>
  );
}
`;

/** What claude writes into Cart.tsx in the video: a free-shipping banner. */
export const CART_WITH_BANNER = cart
  .replace(
    `import { formatPrice } from "../lib/money";\n`,
    `import { formatPrice } from "../lib/money";\n\nconst FREE_SHIPPING_FROM = 50;\n`,
  )
  .replace(
    `      <h2>Your cart</h2>\n`,
    `      <h2>Your cart</h2>\n      {total < FREE_SHIPPING_FROM && (\n        <p className="banner">Add {formatPrice(FREE_SHIPPING_FROM - total)} for free shipping</p>\n      )}\n`,
  );

const cartHead = cart.replace(`<strong>Total {formatPrice(total)}</strong>`, `<strong>{formatPrice(total)}</strong>`);

const app = `import { Cart } from "./components/Cart";
import { Catalog } from "./components/Catalog";
import { Header } from "./components/Header";

export default function App() {
  return (
    <>
      <Header />
      <main className="layout">
        <Catalog />
        <Cart />
      </main>
    </>
  );
}
`;

const client = `const BASE = import.meta.env.VITE_PAYMENTS_URL ?? "http://localhost:8080";

export async function charge(cartId: string, token: string) {
  const res = await fetch(\`\${BASE}/v1/charges\`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ cart_id: cartId, token }),
  });
  if (!res.ok) throw new Error(\`charge failed: \${res.status}\`);
  return (await res.json()) as { id: string; status: "succeeded" | "pending" };
}
`;

const charge = `package charge

import (
	"context"
	"errors"
	"time"
)

// ErrDeclined is returned when the card network declines the charge.
var ErrDeclined = errors.New("charge declined")

type Charge struct {
	ID       string
	CartID   string
	AmountCt int64
	Status   string
	Created  time.Time
}

// Create charges the cart's total once: a retry with the same key returns the first result.
func (s *Service) Create(ctx context.Context, cartID, token, idempotencyKey string) (*Charge, error) {
	if prev, ok := s.store.ByKey(ctx, idempotencyKey); ok {
		return prev, nil
	}
	amount, err := s.carts.Total(ctx, cartID)
	if err != nil {
		return nil, err
	}
	return s.gateway.Charge(ctx, token, amount, idempotencyKey)
}
`;

const mainGo = `package main

import (
	"log"
	"net/http"

	"acme.dev/payments/internal/charge"
)

func main() {
	svc := charge.NewService()
	mux := http.NewServeMux()
	mux.Handle("POST /v1/charges", charge.Handler(svc))
	log.Println("payments-api on :8080")
	log.Fatal(http.ListenAndServe(":8080", mux))
}
`;

const mainTf = `terraform {
  required_version = ">= 1.8"
  backend "s3" {
    bucket = "acme-terraform-state"
    key    = "prod/core.tfstate"
    region = "eu-north-1"
  }
}

module "eks" {
  source          = "./modules/eks"
  cluster_name    = "acme-prod"
  cluster_version = "1.31"
  node_groups = {
    general = { instance_types = ["m6i.large"], min = 3, max = 12 }
  }
}
`;

export const REPOS: Record<string, MockRepo> = {
  storefront: {
    name: "storefront",
    branch: "feat/checkout-v2",
    ahead: 1,
    behind: 2,
    changes: { "src/components/Cart.tsx": "M" },
    head: {
      "README.md": "# storefront\n\nThe acme web shop. `npm run dev` starts it on :5173.\n",
      "package.json": `{\n  "name": "storefront",\n  "private": true,\n  "scripts": { "dev": "vite", "build": "vite build" }\n}\n`,
      "src/App.tsx": app,
      "src/components/Cart.tsx": cartHead,
      "src/components/Catalog.tsx": `export function Catalog() {\n  return <section className="catalog">…</section>;\n}\n`,
      "src/components/Header.tsx": `export function Header() {\n  return <header>acme</header>;\n}\n`,
      "src/api/client.ts": client,
      "src/lib/money.ts": `export const formatPrice = (n: number) =>\n  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(n);\n`,
      "src/state/cart.ts": `export function useCart() {\n  // …\n  return { items: [], total: 0, remove: (_id: string) => {} };\n}\n`,
    },
    branches: [["feat/checkout-v2", "2 hours ago"], ["main", "yesterday"], ["fix/price-rounding", "3 days ago"]],
    remote: [["origin/feat/gift-cards", "5 hours ago"]],
    incoming: [
      "Updating 4f1c2ab..9d03e7f",
      "Fast-forward",
      " src/components/Header.tsx | 4 ++--",
      " src/lib/money.ts          | 2 +-",
      " 2 files changed, 3 insertions(+), 3 deletions(-)",
    ],
  },
  "payments-api": {
    name: "payments-api",
    branch: "main",
    ahead: 0,
    behind: 0,
    changes: {},
    head: {
      "README.md": "# payments-api\n\nCharges carts through the card gateway. `go run ./cmd/server`.\n",
      "go.mod": "module acme.dev/payments\n\ngo 1.23\n",
      "cmd/server/main.go": mainGo,
      "internal/charge/charge.go": charge,
      "internal/charge/handler.go": `package charge\n\nimport "net/http"\n\nfunc Handler(s *Service) http.Handler {\n\treturn http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {\n\t\t// …\n\t})\n}\n`,
    },
    branches: [["main", "today"], ["feat/refunds", "4 days ago"]],
    remote: [],
  },
  infra: {
    name: "infra",
    branch: "main",
    ahead: 0,
    behind: 0,
    changes: { "modules/cdn/main.tf": "U" },
    head: {
      "README.md": "# infra\n\nacme's AWS: EKS, the CDN and the state backend.\n",
      "main.tf": mainTf,
      "variables.tf": `variable "region" {\n  type    = string\n  default = "eu-north-1"\n}\n`,
      "modules/eks/main.tf": `resource "aws_eks_cluster" "this" {\n  name    = var.cluster_name\n  version = var.cluster_version\n}\n`,
    },
    branches: [["main", "today"]],
    remote: [],
  },
};

/** Files that exist only in the working tree (new, not at HEAD). */
const NEW_FILES: Record<string, string> = {
  [`${CODE}/infra/modules/cdn/main.tf`]: `resource "aws_cloudfront_distribution" "shop" {\n  enabled = true\n  # …\n}\n`,
};

/** The analytics repo the video clones. */
export const CLONE_REPO: MockRepo = {
  name: "analytics",
  branch: "main",
  ahead: 0,
  behind: 0,
  changes: {},
  head: {
    "README.md": "# analytics\n\nEvents from the shop, into the warehouse.\n",
    "pipeline/events.sql": "select event, count(*) from events group by 1;\n",
  },
  branches: [["main", "today"]],
  remote: [],
};

/** The working tree of every repo: absolute path -> text. */
export const files = new Map<string, string>();

export function addRepo(repo: MockRepo) {
  for (const [rel, text] of Object.entries(repo.head)) files.set(`${CODE}/${repo.name}/${rel}`, text);
}

for (const repo of Object.values(REPOS)) addRepo(repo);
files.set(`${CODE}/storefront/src/components/Cart.tsx`, cart);
for (const [p, text] of Object.entries(NEW_FILES)) files.set(p, text);

/** The repo a path belongs to, and the path inside it. */
export function repoOf(path: string): { repo: MockRepo; rel: string } | null {
  const rest = path.startsWith(`${CODE}/`) ? path.slice(CODE.length + 1) : null;
  if (!rest) return null;
  const [name, ...parts] = rest.split("/");
  const repo = REPOS[name] ?? (name === CLONE_REPO.name ? CLONE_REPO : undefined);
  return repo ? { repo, rel: parts.join("/") } : null;
}
