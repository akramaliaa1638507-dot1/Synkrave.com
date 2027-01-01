import { Passkey } from "react-native-passkey";

/** The phone's passkey prompt. The web build uses passkey.web.ts instead. */
export const passkeysSupported = (): boolean => Passkey.isSupported();

export const createPasskey = (options: unknown): Promise<unknown> => Passkey.create(options as Parameters<typeof Passkey.create>[0]);

export const getPasskey = (options: unknown): Promise<unknown> => Passkey.get(options as Parameters<typeof Passkey.get>[0]);
