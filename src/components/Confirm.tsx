import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import { bg } from '../i18n/bg';
import { Dialog, DialogBody, DialogFooter } from './Dialog';

export interface ConfirmOptions {
  title: string;
  body: string;
  confirmLabel?: string;
  danger?: boolean;
}

type ConfirmFn = (options: ConfirmOptions) => Promise<boolean>;

const ConfirmContext = createContext<ConfirmFn>(() => Promise.resolve(false));

export function useConfirm(): ConfirmFn {
  return useContext(ConfirmContext);
}

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<(ConfirmOptions & { resolve: (ok: boolean) => void }) | null>(null);

  const confirm = useCallback<ConfirmFn>(
    (options) => new Promise<boolean>((resolve) => setState({ danger: true, ...options, resolve })),
    [],
  );

  const finish = (ok: boolean) => {
    state?.resolve(ok);
    setState(null);
  };

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      <Dialog open={state !== null} title={state?.title ?? ''} onClose={() => finish(false)}>
        <DialogBody>
          <p className="confirm-body">{state?.body}</p>
        </DialogBody>
        <DialogFooter>
          <button type="button" className="btn btn-secondary" onClick={() => finish(false)}>
            {bg.common.cancel}
          </button>
          <button
            type="button"
            className={state?.danger ? 'btn btn-danger' : 'btn btn-primary'}
            onClick={() => finish(true)}
            autoFocus
          >
            {state?.confirmLabel ?? bg.common.delete}
          </button>
        </DialogFooter>
      </Dialog>
    </ConfirmContext.Provider>
  );
}
