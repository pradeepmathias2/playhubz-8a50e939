import { createContext, useContext } from "react";

export const TvContext = createContext({ enabled: false, toggle: () => {} });
export const useTvMode = () => useContext(TvContext);
