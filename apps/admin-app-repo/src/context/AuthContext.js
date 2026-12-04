// context/AuthContext.js
import { logoutSession } from '@shared-lib-v2/utils/API/secureLogout';

import { createContext, useContext, useEffect, useState } from "react";
import { useRouter } from "next/router";
import { login } from "../services/LoginService";

const AuthContext = createContext();

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const router = useRouter();

  useEffect(() => {
    const fetchUser = async () => {
      try {
        if (typeof window !== "undefined" && window.localStorage) {
          const userData = localStorage.getItem("token");
          setUser(userData);
        }
      } catch (error) {
        console.error("Failed to fetch user:", error);
      } finally {
        setLoading(false);
      }
    };

    fetchUser();
  }, []);

  const loginFun = async (username, password) => {
    const userData = await login({
      username: username,
      password: password,
    });
    setUser(userData?.result?.access_token);
  };

  // Returns the result so the caller can show an error and retry when it failed.
  const logoutFun = async () => {
    const result = await logoutSession();
    if (result.status !== "failed") {
      window.location.replace("/login");
    }
    return result;
  };

  return (
    <AuthContext.Provider value={{ user, loading, loginFun, logoutFun }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
