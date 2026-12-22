/**
 * Fixed configuration: networks, official USDC contracts and RPC operators.
 * Nothing here can be changed by a tool caller.
 */

export interface RpcSource {
  /** Stable public label used in evidence. */
  readonly id: string;
  /** Who runs the endpoint. Two sources of one network never share an operator. */
  readonly operator: string;
  readonly url: string;
  /** Largest eth_getLogs block span the endpoint accepted when probed on 2026-12-22. */
  readonly maxLogRange: bigint;
}

export interface NetworkConfig {
  readonly networkId: string;
  readonly chainId: bigint;
  readonly label: string;
  /** Lowercase. Source: https://developers.circle.com/stablecoins/usdc-contract-addresses (read 2026-12-22). */
  readonly usdc: string;
  readonly sources: readonly RpcSource[];
}

/** No conclusion about the chain is drawn from fewer agreeing operators than this. */
export const MIN_SOURCES = 2;

export const NETWORK_IDS = ["eip155:8453", "eip155:84532"] as const;
export type NetworkId = (typeof NETWORK_IDS)[number];

export const NETWORKS: Readonly<Record<NetworkId, NetworkConfig>> = {
  "eip155:8453": {
    networkId: "eip155:8453",
    chainId: 8453n,
    label: "Base mainnet",
    usdc: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913",
    sources: [
      { id: "tenderly", operator: "Tenderly", url: "https://base.gateway.tenderly.co/", maxLogRange: 10_000n },
      { id: "publicnode", operator: "Allnodes", url: "https://base-rpc.publicnode.com/", maxLogRange: 10_000n },
      { id: "base", operator: "Base", url: "https://mainnet.base.org/", maxLogRange: 200n },
      { id: "drpc", operator: "dRPC", url: "https://base.drpc.org/", maxLogRange: 100n },
    ],
  },
  "eip155:84532": {
    networkId: "eip155:84532",
    chainId: 84532n,
    label: "Base Sepolia",
    usdc: "0x036cbd53842c5426634e7929541ec2318f3dcf7e",
    sources: [
      { id: "tenderly", operator: "Tenderly", url: "https://base-sepolia.gateway.tenderly.co/", maxLogRange: 10_000n },
      { id: "publicnode", operator: "Allnodes", url: "https://base-sepolia-rpc.publicnode.com/", maxLogRange: 10_000n },
      { id: "base", operator: "Base", url: "https://sepolia.base.org/", maxLogRange: 200n },
    ],
  },
};
