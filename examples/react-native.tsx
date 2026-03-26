/**
 * Example: React Native with AsyncStorage
 */
import React from "react";
import { View, Text, Button } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  FeatureFlagProvider,
  useFlag,
  useFlagStatus,
  useRefreshFlags,
} from "react-feature-flagkit";

export function App() {
  return (
    <FeatureFlagProvider
      flags={[{ key: "new-home", defaultValue: false, enabled: true }]}
      remote={{
        url: "https://your-api.com/flags",
        pollingInterval: 5 * 60 * 1000,
        headers: { Authorization: "Bearer your-token" },
      }}
      storage={AsyncStorage}
      user={{ id: "rn-user-1" }}
    >
      <HomeScreen />
    </FeatureFlagProvider>
  );
}

function HomeScreen() {
  const newHome = useFlag("new-home", false);
  const { isLoading } = useFlagStatus();
  const refresh = useRefreshFlags();
  if (isLoading) return <Text>Loading...</Text>;
  return (
    <View>
      {newHome ? <Text>New Home</Text> : <Text>Old Home</Text>}
      <Button title="Refresh Flags" onPress={refresh} />
    </View>
  );
}
