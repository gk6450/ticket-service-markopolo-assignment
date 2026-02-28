import * as buggyService from "./buggyTicketService";
import * as fixedService from "./fixedTicketService";
import { appConfig, TicketServiceMode } from "../../shared/config";

const mode: TicketServiceMode = appConfig.ticketServiceMode;
const service = mode === "fixed" ? fixedService : buggyService;

export const purchaseTickets = service.purchaseTickets;
export const getPool = service.getPool;
export const ticketServiceMode = mode;
