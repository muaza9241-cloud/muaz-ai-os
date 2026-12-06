import ky from "ky";

export const apiClient = ky.create({
  prefixUrl: "/api",
  credentials: "include",
  timeout: 30000,
  retry: {
    limit: 1,
    methods: ["get"],
  },
});
