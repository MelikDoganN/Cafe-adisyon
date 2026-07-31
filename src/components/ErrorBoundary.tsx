import { Component, type ErrorInfo, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'

type Props = { children: ReactNode }
type State = { hasError: boolean }

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false }

  static getDerivedStateFromError(): State {
    return { hasError: true }
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('UI Error:', error, info)
  }

  render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div className="flex h-full items-center justify-center bg-background p-6">
          <Card className="max-w-md">
            <CardHeader>
              <CardTitle>Beklenmeyen bir hata oluştu</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <p className="text-sm text-muted-foreground">
                Uygulama beklenmeyen bir durumla karşılaştı. Açık adisyonlarınız veritabanında
                güvende. Lütfen sayfayı yenileyin.
              </p>
              <Button onClick={() => window.location.reload()}>Yeniden Yükle</Button>
            </CardContent>
          </Card>
        </div>
      )
    }
    return this.props.children
  }
}
