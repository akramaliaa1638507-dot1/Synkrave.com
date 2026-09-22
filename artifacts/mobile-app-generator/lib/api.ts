export interface LoginInput {
  email: string;
  password?: string;
}

export interface RegisterInput {
  email: string;
  password?: string;
  name?: string;
}

const API_URL = process.env.EXPO_PUBLIC_DOMAIN || '';

export const api = {
  async login(input: LoginInput) {
    const response = await fetch(`${API_URL}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
    if (!response.ok) throw new Error('Login failed');
    return response.json();
  },

  async register(input: RegisterInput) {
    const response = await fetch(`${API_URL}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
    if (!response.ok) throw new Error('Registration failed');
    return response.json();
  },

  async loginWithGoogle(token: string) {
    const response = await fetch(`${API_URL}/api/auth/google`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token }),
    });
    if (!response.ok) throw new Error('Google login failed');
    return response.json();
  }
};
