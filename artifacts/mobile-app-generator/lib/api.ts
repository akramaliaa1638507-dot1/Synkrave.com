loginWithGoogle(idToken: string, options: CallOptions = {}): Promise<AuthSession> {
  return request({
    ...options,
    method: "POST",
    path: "/api/auth/google",
    body: { token: idToken },
    parse: (data: any) => {
      if (!data || !data.token) {
        throw new Error("Invalid response: Missing token");
      }
      return data as AuthSession;
    },
  });
},
