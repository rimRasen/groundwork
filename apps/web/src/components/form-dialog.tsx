/**
 * A dialog with one form: a button opens it, sending closes it. An error stays in the dialog
 * and is read out. The dialog can't be closed while it sends, so no error goes unseen.
 */
import { useMutation } from "@tanstack/react-query";
import {
  type FormEvent,
  type ReactElement,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import { ApiError } from "@/api";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { errorText } from "@/error-text";
import { cn } from "@/lib/utils";

type Props = {
  trigger: ReactElement;
  title: string;
  description: string;
  submit: string;
  destructive?: boolean;
  /** Room for a table. */
  wide?: boolean;
  /** False keeps the send button off. */
  ready?: boolean;
  onOpen?: () => void;
  /** Closed without sending. */
  onClose?: () => void;
  /** Answers with a message that says what was done. */
  send: (form: FormData) => Promise<string>;
  /** Called when it worked and the dialog is gone. It decides where the focus goes. */
  onDone: (message: string) => void;
  /** Field names whose errors the fields show themselves. */
  fields?: readonly string[];
  children: ReactNode | ((wrong: (field: string) => boolean, error: unknown) => ReactNode);
};

export function FormDialog(props: Props) {
  const { ready = true, fields = [], children } = props;
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  /** Set once it worked. */
  const message = useRef<string>(undefined);
  const form = useRef<HTMLFormElement>(null);
  const { mutate, reset, error, isPending } = useMutation({
    mutationFn: props.send,
    onSuccess: (done) => {
      message.current = done;
      setOpen(false);
    },
  });

  const wrong = (field: string) => error instanceof ApiError && error.fields.includes(field);
  const shownByFields = fields.some(wrong);
  useEffect(() => {
    if (error) form.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus();
  }, [error]);

  const change = (next: boolean) => {
    if (isPending) return;
    if (next) {
      message.current = undefined;
      reset();
      props.onOpen?.();
    } else {
      props.onClose?.();
    }
    setOpen(next);
  };
  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (ready && !isPending) mutate(new FormData(event.currentTarget));
  };

  return (
    <Dialog open={open} onOpenChange={change}>
      <DialogTrigger asChild>{props.trigger}</DialogTrigger>
      <DialogContent
        className={cn("max-h-[calc(100dvh-2rem)] overflow-y-auto", props.wide && "sm:max-w-3xl")}
        onCloseAutoFocus={(event) => {
          if (message.current === undefined) return;
          event.preventDefault();
          props.onDone(message.current);
        }}
      >
        <DialogHeader>
          <DialogTitle className="leading-snug">{props.title}</DialogTitle>
          <DialogDescription>{props.description}</DialogDescription>
        </DialogHeader>
        <form ref={form} onSubmit={onSubmit} className="grid gap-4">
          {typeof children === "function" ? children(wrong, error) : children}
          {error && !shownByFields && (
            <p role="alert" className="text-sm text-destructive">
              {errorText(t, error)}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => change(false)}>
              {t("actions.cancel")}
            </Button>
            <Button
              type="submit"
              variant={props.destructive ? "destructive" : "default"}
              disabled={!ready || isPending}
            >
              {props.submit}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
