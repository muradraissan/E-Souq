// Gateway registry. The single place that decides which gateway implementation
// is wired up per gateway name. In dev that's the mock; in prod it'll be the
// real HTTP-client implementation. Services NEVER pick a gateway by name —
// they call `resolveGateway(name)` and operate on the returned interface,
// which means swapping mock→real is a one-line edit here.

import type { PaymentGateway } from "./gateway.interface.js";
import { zaincashMock } from "./mocks/zaincash.mock.js";
import { kicardMock } from "./mocks/kicard.mock.js";

export type GatewayName = "zaincash" | "kicard";

const REGISTRY: Record<GatewayName, PaymentGateway> = {
  zaincash: zaincashMock,
  kicard: kicardMock,
};

export function resolveGateway(name: GatewayName): PaymentGateway {
  return REGISTRY[name];
}

export function isGatewayName(s: string): s is GatewayName {
  return s === "zaincash" || s === "kicard";
}

export type { PaymentGateway } from "./gateway.interface.js";
export { maskForLog } from "./gateway.interface.js";
