// Where each site lives, for local runs and for the deployed sites.
const local = process.env.FIXRIGHT_ENV === "local";

export const SITES = local
  ? {
    fixright: "http://127.0.0.1:8080",
    plumber: "http://127.0.0.1:8081",
    hvac: "http://127.0.0.1:8082",
    electrician: "http://127.0.0.1:8083",
    plumber2: "http://127.0.0.1:8084",
    hvac2: "http://127.0.0.1:8085",
  }
  : {
    fixright: "https://fixright-rho.vercel.app",
    plumber: "https://fixright-plumber.vercel.app",
    hvac: "https://fixright-hvac.vercel.app",
    electrician: "https://fixright-electrician.vercel.app",
    plumber2: "https://fixright-plumber2.vercel.app",
    hvac2: "https://fixright-hvac2.vercel.app",
  };

export const PIN = process.env.BOOKINGS_PIN || "482913";
export const IS_LOCAL = local;
