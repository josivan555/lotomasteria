ALTER TABLE public.bolao_participantes
  ADD COLUMN IF NOT EXISTS pago_em timestamptz;

CREATE FUNCTION public.registrar_confirmacao_cota()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NEW.status IS DISTINCT FROM 'pago' THEN
    NEW.pago_em := NULL;
  ELSIF TG_OP = 'INSERT' THEN
    NEW.pago_em := now();
  ELSIF OLD.status IS DISTINCT FROM 'pago' THEN
    NEW.pago_em := now();
  ELSE
    NEW.pago_em := OLD.pago_em;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER registrar_confirmacao_cota
BEFORE INSERT OR UPDATE OF status, pago_em ON public.bolao_participantes
FOR EACH ROW EXECUTE FUNCTION public.registrar_confirmacao_cota();
