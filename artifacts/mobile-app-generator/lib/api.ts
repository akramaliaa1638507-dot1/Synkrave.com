loginWithGoogle(idToken: string, options: CallOptions = {}): Promise<AuthSession> {
  return request({
    ...options,
    method: "POST",
    path: "/api/auth/google",
    body: { idToken },
    parse: expectShape(z.object({ token: z.string(), expiresAt: z.string(), user: userSchema })),
  });
},
