// Lyhyt ilmoitus alareunassa, valinnaisella toiminnolla (esim. "Kumoa")
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

const ToastContext = createContext(() => {});
export const useToast = () => useContext(ToastContext);

export function ToastProvider({ children }) {
  const [toast, setToast] = useState(null);
  const timer = useRef(null);
  const show = useCallback((message, { actionLabel, onAction, duration = 5000 } = {}) => {
    clearTimeout(timer.current);
    const id = Date.now() + Math.random();
    setToast({ id, message, actionLabel, onAction });
    timer.current = setTimeout(() => setToast(t => (t?.id === id ? null : t)), duration);
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <ToastContext.Provider value={show}>
      {children}
      {toast && createPortal(
        <div className="toast" role="status" aria-live="polite">
          <span>{toast.message}</span>
          {toast.actionLabel && (
            <button onClick={() => { setToast(null); toast.onAction(); }}>{toast.actionLabel}</button>
          )}
        </div>,
        document.body
      )}
    </ToastContext.Provider>
  );
}
