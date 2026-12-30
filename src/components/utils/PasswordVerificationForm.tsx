import { useEffect, useMemo, useRef, useState } from 'react'
import { yupResolver } from '@hookform/resolvers/yup'
import type { TFunction } from 'i18next'
import { EyeIcon, EyeOffIcon } from 'lucide-react'
import { useForm, type SubmitHandler } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import * as yup from 'yup'
import { Button } from '@/components/ui/button'
import { hashPassword } from '@/lib/hash'
import { cn, debounce, type WalletFileName } from '@/lib/utils'
import { Field, FieldError, FieldLabel } from '../ui/field'
import { InputGroup, InputGroupAddon, InputGroupInput } from '../ui/input-group'
import { Spinner } from '../ui/spinner'

type PasswordVerificationFormValues = {
  password: string
}

const debouncedHashPassword = debounce(hashPassword, 210)

type PasswordVerificationI18nKeyPrefix = 'settings.seed_modal.verification' | 'settings.xpubs_modal.verification'

const passwordVerificationFormSchema = (
  walletFileName: WalletFileName,
  hashedPassword: string,
  t: TFunction,
  i18nKeyPrefix: PasswordVerificationI18nKeyPrefix,
) => {
  return yup
    .object({
      password: yup
        .string()
        .required()
        .test('verify-password-test', async (value) => {
          try {
            const hashed = await debouncedHashPassword(value, walletFileName)
            if (hashedPassword !== hashed) {
              const errorMessage = t(`${i18nKeyPrefix}.text_error_password_incorrect`)
              return new yup.ValidationError(errorMessage, undefined, 'password', undefined, true)
            }
            return true
          } catch (error: unknown) {
            const reason = (error instanceof Error ? error.message : undefined) || t('global.errors.reason_unknown')
            const errorMessage = t(`${i18nKeyPrefix}.text_error`, { reason })
            throw new yup.ValidationError(errorMessage, undefined, 'password', undefined, true)
          }
        }),
    })
    .required()
}

type PasswordVerificationFormProps = {
  walletFileName: WalletFileName
  hashedPassword: string
  onSubmit: SubmitHandler<PasswordVerificationFormValues>
  onCancel?: () => void | Promise<void>
  open?: boolean
  className?: string
  disabled?: boolean
  i18nKeyPrefix: PasswordVerificationI18nKeyPrefix
}

export const PasswordVerificationForm = ({
  walletFileName,
  onSubmit,
  hashedPassword,
  disabled,
  className,
  onCancel,
  open = true,
  i18nKeyPrefix,
}: PasswordVerificationFormProps) => {
  const { t } = useTranslation()
  const [showPassword, setShowPassword] = useState(false)
  const operationIdRef = useRef(0)

  const schema = useMemo(() => {
    return passwordVerificationFormSchema(walletFileName, hashedPassword, t, i18nKeyPrefix)
  }, [walletFileName, hashedPassword, t, i18nKeyPrefix])

  const resolver = useMemo(() => {
    const baseResolver = yupResolver(schema)
    return async (...args: Parameters<typeof baseResolver>) => {
      const resolveOperationId = operationIdRef.current
      const result = await baseResolver(...args)
      if (operationIdRef.current !== resolveOperationId) {
        return { values: {}, errors: {} }
      }
      return result
    }
  }, [schema])

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm({
    mode: 'onSubmit',
    reValidateMode: 'onSubmit',
    defaultValues: { password: '' },
    resolver,
  })

  useEffect(() => {
    operationIdRef.current += 1
    reset({ password: '' })
    return () => {
      operationIdRef.current += 1
    }
  }, [open, walletFileName, hashedPassword, reset])

  const doOnSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    operationIdRef.current += 1
    const submitOperationId = operationIdRef.current
    const submitHandler = handleSubmit((values, submitEvent) => {
      if (!open || operationIdRef.current !== submitOperationId) {
        return
      }
      return onSubmit(values, submitEvent)
    })
    return submitHandler(event)
  }

  const handleCancel = () => {
    operationIdRef.current += 1
    reset({ password: '' })
    return onCancel?.()
  }

  return (
    <form onSubmit={(event) => void doOnSubmit(event)} className={cn('flex flex-col gap-4', className)} noValidate>
      <Field data-invalid={errors.password !== undefined}>
        <FieldLabel htmlFor="password-verification-input-password">{t(`${i18nKeyPrefix}.label_password`)}</FieldLabel>
        <InputGroup>
          <InputGroupInput
            id="password-verification-input-password"
            {...register('password', {
              required: true,
              disabled,
            })}
            type={showPassword ? 'text' : 'password'}
            autoComplete="off"
            placeholder={t(`${i18nKeyPrefix}.placeholder_password`)}
          />
          <InputGroupAddon align="inline-end">
            <Button
              tabIndex={-1}
              type="button"
              variant="link"
              size="icon"
              onClick={() => setShowPassword((val) => !val)}
              aria-label={showPassword ? t('global.hide_password') : t('global.show_password')}
            >
              {showPassword ? <EyeIcon /> : <EyeOffIcon />}
            </Button>
          </InputGroupAddon>
        </InputGroup>
        {errors.password?.message && <FieldError>{errors.password.message}</FieldError>}
      </Field>

      <Field
        orientation="horizontal"
        className="flex-col-reverse items-stretch justify-end sm:flex-row sm:items-center [&>*]:w-full sm:[&>*]:w-auto"
      >
        {onCancel !== undefined && (
          <Button type="button" variant="outline" onClick={() => void handleCancel()}>
            {t('global.cancel')}
          </Button>
        )}
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? (
            <>
              <Spinner className="motion-reduce:hidden" />
              {t(`${i18nKeyPrefix}.text_button_submitting`)}
            </>
          ) : (
            t(`${i18nKeyPrefix}.text_button_submit`)
          )}
        </Button>
      </Field>
    </form>
  )
}
