#!/usr/bin/env node
import type { AddressInfo } from "node:net";

import type { App } from "./app";
import { createApp } from "./app";
import { config } from "./config";
import { eventLoopChecker } from "./utils/event-loop-checker";

eventLoopChecker((cycleTime: number) => {
    // oxlint-disable-next-line no-console -- logging
    console.log(`We waited for ${cycleTime}`);
});

async function main(): Promise<App> {
    const app = createApp();

    await app.listen({
        host: "::",
        port: config.API_PORT,
    });

    const address = app.server.address();

    if (address === null) {
        throw new Error("No address, not listening.");
    }

    // oxlint-disable-next-line no-console -- logging
    console.log(`Server listening on ${prettyAddress(address)}`);

    return app;
}

function prettyAddress(addressInfo: AddressInfo | string): string {
    if (typeof addressInfo === "string") {
        console.warn("Listening on a pipe");
        return addressInfo;
    }

    let { address } = addressInfo;

    if (addressInfo.family.toLowerCase() === "ipv6") {
        address = `[${addressInfo.address}]`;

        // this means we've bound to ALL interfaces, so we change it to localhost
        if (address === "[::]") {
            address = "localhost";
        }
    }

    return `http://${address}:${addressInfo.port}`;
}

const server = await main();

if (import.meta.hot === undefined) {
    const shutdown = async (): Promise<void> => {
        try {
            await server.close();
        } catch (error: unknown) {
            console.error(error);
            process.exitCode = 1;
        }

        process.exit();
    };

    // the kernel does not apply the default action of a signal to PID 1
    for (const signal of ["SIGINT", "SIGTERM"] as const) {
        process.once(signal, () => {
            void shutdown();
        });
    }
} else {
    const close = async (): Promise<undefined> => {
        return server.close();
    };

    import.meta.hot.accept(() => {
        void (async (): Promise<void> => {
            try {
                await close();
            } catch (error: unknown) {
                console.error(error);
            }
        })();
    });

    import.meta.hot.dispose(() => {
        void (async (): Promise<void> => {
            try {
                await close();
            } catch (error: unknown) {
                console.error(error);
            }
        })();
    });
}
