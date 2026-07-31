import { contextBridge, ipcRenderer } from 'electron'
import { IPC, type IpcChannel } from '../../shared/ipc-channels'
import type { IpcResult } from '../../shared/types'

async function invoke<T>(channel: IpcChannel, ...args: unknown[]): Promise<IpcResult<T>> {
  return ipcRenderer.invoke(channel, ...args) as Promise<IpcResult<T>>
}

const api = {
  app: {
    getStatus: () => invoke(IPC.APP_GET_STATUS),
    getVersion: () => invoke(IPC.APP_GET_VERSION),
    openPath: (target: string) => invoke(IPC.APP_OPEN_PATH, target)
  },
  setup: {
    get: () => invoke(IPC.SETUP_GET),
    complete: (payload: unknown) => invoke(IPC.SETUP_COMPLETE, payload),
    pickLogo: () => invoke(IPC.SETUP_PICK_LOGO)
  },
  auth: {
    login: (payload: unknown) => invoke(IPC.AUTH_LOGIN, payload),
    logout: () => invoke(IPC.AUTH_LOGOUT),
    currentUser: () => invoke(IPC.AUTH_CURRENT_USER),
    ensureSession: () => invoke(IPC.AUTH_ENSURE_SESSION),
    changePassword: (payload: unknown) => invoke(IPC.AUTH_CHANGE_PASSWORD, payload),
    resetPassword: (payload: unknown) => invoke(IPC.AUTH_RESET_PASSWORD, payload)
  },
  users: {
    list: () => invoke(IPC.USERS_LIST),
    create: (payload: unknown) => invoke(IPC.USERS_CREATE, payload),
    update: (payload: unknown) => invoke(IPC.USERS_UPDATE, payload),
    setActive: (payload: unknown) => invoke(IPC.USERS_SET_ACTIVE, payload)
  },
  areas: {
    list: () => invoke(IPC.AREAS_LIST),
    create: (payload: unknown) => invoke(IPC.AREAS_CREATE, payload),
    update: (payload: unknown) => invoke(IPC.AREAS_UPDATE, payload),
    reorder: (payload: unknown) => invoke(IPC.AREAS_REORDER, payload),
    setActive: (payload: unknown) => invoke(IPC.AREAS_SET_ACTIVE, payload)
  },
  tables: {
    list: () => invoke(IPC.TABLES_LIST),
    create: (payload: unknown) => invoke(IPC.TABLES_CREATE, payload),
    createBulk: (payload: unknown) => invoke(IPC.TABLES_CREATE_BULK, payload),
    update: (payload: unknown) => invoke(IPC.TABLES_UPDATE, payload),
    reorder: (payload: unknown) => invoke(IPC.TABLES_REORDER, payload),
    setActive: (payload: unknown) => invoke(IPC.TABLES_SET_ACTIVE, payload),
    delete: (payload: unknown) => invoke(IPC.TABLES_DELETE, payload),
    setStatus: (payload: unknown) => invoke(IPC.TABLES_SET_STATUS, payload)
  },
  categories: {
    list: () => invoke(IPC.CATEGORIES_LIST),
    create: (payload: unknown) => invoke(IPC.CATEGORIES_CREATE, payload),
    update: (payload: unknown) => invoke(IPC.CATEGORIES_UPDATE, payload),
    reorder: (payload: unknown) => invoke(IPC.CATEGORIES_REORDER, payload),
    setActive: (payload: unknown) => invoke(IPC.CATEGORIES_SET_ACTIVE, payload)
  },
  products: {
    list: (payload?: unknown) => invoke(IPC.PRODUCTS_LIST, payload),
    get: (payload: unknown) => invoke(IPC.PRODUCTS_GET, payload),
    create: (payload: unknown) => invoke(IPC.PRODUCTS_CREATE, payload),
    update: (payload: unknown) => invoke(IPC.PRODUCTS_UPDATE, payload),
    setActive: (payload: unknown) => invoke(IPC.PRODUCTS_SET_ACTIVE, payload),
    bulkPrice: (payload: unknown) => invoke(IPC.PRODUCTS_BULK_PRICE, payload),
    pickImage: (payload?: unknown) => invoke(IPC.PRODUCTS_PICK_IMAGE, payload),
    removeImage: (payload: unknown) => invoke(IPC.PRODUCTS_REMOVE_IMAGE, payload),
    discardPendingImage: (payload: unknown) => invoke(IPC.PRODUCTS_DISCARD_PENDING_IMAGE, payload)
  },
  orders: {
    getOpenByTable: (payload: unknown) => invoke(IPC.ORDERS_GET_OPEN_BY_TABLE, payload),
    get: (payload: unknown) => invoke(IPC.ORDERS_GET, payload),
    open: (payload: unknown) => invoke(IPC.ORDERS_OPEN, payload),
    addItem: (payload: unknown) => invoke(IPC.ORDERS_ADD_ITEM, payload),
    updateItem: (payload: unknown) => invoke(IPC.ORDERS_UPDATE_ITEM, payload),
    cancelItem: (payload: unknown) => invoke(IPC.ORDERS_CANCEL_ITEM, payload),
    applyDiscount: (payload: unknown) => invoke(IPC.ORDERS_APPLY_DISCOUNT, payload),
    setNote: (payload: unknown) => invoke(IPC.ORDERS_SET_NOTE, payload),
    transfer: (payload: unknown) => invoke(IPC.ORDERS_TRANSFER, payload),
    merge: (payload: unknown) => invoke(IPC.ORDERS_MERGE, payload),
    split: (payload: unknown) => invoke(IPC.ORDERS_SPLIT, payload),
    cancelSplit: (payload: unknown) => invoke(IPC.ORDERS_CANCEL_SPLIT, payload),
    cancel: (payload: unknown) => invoke(IPC.ORDERS_CANCEL, payload)
  },
  sales: {
    quick: (payload: unknown) => invoke(IPC.SALES_QUICK, payload),
    payOrder: (payload: unknown) => invoke(IPC.SALES_PAY_ORDER, payload),
    paySelected: (payload: unknown) => invoke(IPC.SALES_PAY_SELECTED, payload),
    get: (payload: unknown) => invoke(IPC.SALES_GET, payload),
    list: (payload?: unknown) => invoke(IPC.SALES_LIST, payload),
    cancel: (payload: unknown) => invoke(IPC.SALES_CANCEL, payload),
    refund: (payload: unknown) => invoke(IPC.SALES_REFUND, payload)
  },
  refunds: {
    list: (payload?: unknown) => invoke(IPC.REFUNDS_LIST, payload)
  },
  customers: {
    list: () => invoke(IPC.CUSTOMERS_LIST),
    create: (payload: unknown) => invoke(IPC.CUSTOMERS_CREATE, payload),
    update: (payload: unknown) => invoke(IPC.CUSTOMERS_UPDATE, payload),
    get: (payload: unknown) => invoke(IPC.CUSTOMERS_GET, payload),
    ledger: (payload: unknown) => invoke(IPC.CUSTOMERS_LEDGER, payload),
    collect: (payload: unknown) => invoke(IPC.CUSTOMERS_COLLECT, payload),
    adjust: (payload: unknown) => invoke(IPC.CUSTOMERS_ADJUST, payload),
    reverseEntry: (payload: unknown) => invoke(IPC.CUSTOMERS_REVERSE_ENTRY, payload)
  },
  cash: {
    getOpen: () => invoke(IPC.CASH_GET_OPEN),
    open: (payload: unknown) => invoke(IPC.CASH_OPEN, payload),
    close: (payload: unknown) => invoke(IPC.CASH_CLOSE, payload),
    movements: (payload?: unknown) => invoke(IPC.CASH_MOVEMENTS, payload),
    addMovement: (payload: unknown) => invoke(IPC.CASH_ADD_MOVEMENT, payload)
  },
  dashboard: {
    today: () => invoke(IPC.DASHBOARD_TODAY)
  },
  dayEnd: {
    preview: (payload?: unknown) => invoke(IPC.DAYEND_PREVIEW, payload),
    finalize: (payload: unknown) => invoke(IPC.DAYEND_FINALIZE, payload),
    list: (payload?: unknown) => invoke(IPC.DAYEND_LIST, payload),
    get: (payload: unknown) => invoke(IPC.DAYEND_GET, payload)
  },
  reports: {
    summary: (payload: unknown) => invoke(IPC.REPORTS_SUMMARY, payload),
    exportCsv: (payload: unknown) => invoke(IPC.REPORTS_EXPORT_CSV, payload),
    exportPdf: (payload: unknown) => invoke(IPC.REPORTS_EXPORT_PDF, payload)
  },
  print: {
    listPrinters: () => invoke(IPC.PRINT_LIST_PRINTERS),
    receipt: (payload: unknown) => invoke(IPC.PRINT_RECEIPT, payload),
    refund: (payload: unknown) => invoke(IPC.PRINT_REFUND, payload),
    test: (payload?: unknown) => invoke(IPC.PRINT_TEST, payload),
    last: () => invoke(IPC.PRINT_LAST),
    preview: (payload: unknown) => invoke(IPC.PRINT_PREVIEW, payload),
    status: () => invoke(IPC.PRINT_STATUS)
  },
  settings: {
    get: () => invoke(IPC.SETTINGS_GET),
    update: (payload: unknown) => invoke(IPC.SETTINGS_UPDATE, payload),
    factoryReset: (payload: unknown) => invoke(IPC.SETTINGS_FACTORY_RESET, payload)
  },
  backup: {
    create: (payload?: unknown) => invoke(IPC.BACKUP_CREATE, payload),
    list: () => invoke(IPC.BACKUP_LIST),
    chooseDir: () => invoke(IPC.BACKUP_CHOOSE_DIR)
  },
  audit: {
    list: (payload?: unknown) => invoke(IPC.AUDIT_LIST, payload)
  }
}

export type ElectronApi = typeof api

contextBridge.exposeInMainWorld('api', api)
