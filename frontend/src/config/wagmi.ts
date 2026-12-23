import { http, createConfig as createWagmiConfig } from "wagmi";
import { bscTestnet as wagmiBscTestnet } from "wagmi/chains";
import { injected } from "wagmi/connectors";
import { bscTestnet as zamaBscTestnet } from "@zama-fhe/sdk/chains";
import { web } from "@zama-fhe/sdk/web";
import { createConfig as createZamaConfig } from "@zama-fhe/react-sdk/wagmi";

export const wagmiConfig = createWagmiConfig({
  chains: [wagmiBscTestnet],
  connectors: [injected()],
  transports: {
    [wagmiBscTestnet.id]: http(
      (import.meta.env.VITE_BSC_TESTNET_RPC_URL as string | undefined) ||
        "https://data-seed-prebsc-1-s1.bnbchain.org:8545"
    ),
  },
});

export const zamaConfig = createZamaConfig({
  wagmiConfig,
  chains: [zamaBscTestnet],
  relayers: {
    [zamaBscTestnet.id]: web(),
  },
});
