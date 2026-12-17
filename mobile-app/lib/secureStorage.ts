import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

/**
 * Where the sign-in token is kept (review S3). On a phone: the system's encrypted store. In a browser
 * there is no such store (and the browser build signs in with a cookie), so AsyncStorage stays.
 *
 * A token saved by an older version is in AsyncStorage. It is moved on the first read, so nobody is
 * signed out by the update.
 */

// SecureStore accepts only letters, numbers, ".", "-" and "_" in a key.
const safeKey = (key: string) => key.replace(/[^A-Za-z0-9._-]/g, "_");

async function getItem(key: string): Promise<string | null> {
  const secure = await SecureStore.getItemAsync(safeKey(key));
  if (secure !== null) return secure;

  const old = await AsyncStorage.getItem(key);
  if (old === null) return null;
  try {
    await SecureStore.setItemAsync(safeKey(key), old);
    await AsyncStorage.removeItem(key);
  } catch {
    // The move failed: keep using the old copy and try again next time.
  }
  return old;
}

async function setItem(key: string, value: string): Promise<void> {
  await SecureStore.setItemAsync(safeKey(key), value);
  await AsyncStorage.removeItem(key);
}

async function removeItem(key: string): Promise<void> {
  await AsyncStorage.removeItem(key);
  await SecureStore.deleteItemAsync(safeKey(key));
}

export const sessionStorage = Platform.OS === "web" ? AsyncStorage : { getItem, setItem, removeItem };
