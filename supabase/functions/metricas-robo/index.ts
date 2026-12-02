import { handleMetrics } from "./handler.js";

Deno.serve((request) => handleMetrics(request, Deno.env, fetch));
