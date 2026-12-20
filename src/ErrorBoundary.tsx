import { Component, type ErrorInfo, type ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  message: string | null;
}

/**
 * Ловит ошибку рендера (в т.ч. throw из валидации данных) и показывает
 * человеческий текст вместо белого экрана. Решение — docs/decisions.md,
 * «estimatedTotalKopecks бросает при рассинхроне».
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { message: null };

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return { message: error instanceof Error ? error.message : 'Неизвестная ошибка' };
  }

  componentDidCatch(error: unknown, info: ErrorInfo): void {
    // В прототипе достаточно console.error; в production здесь был бы мониторинг.
    console.error('Ошибка рендера кабинета:', error, info.componentStack);
  }

  render(): ReactNode {
    if (this.state.message !== null) {
      return (
        <main className="error-screen">
          <h1>Данные заявки не отображаются</h1>
          <p>
            Что-то пошло не так при обработке данных. Попробуйте обновить страницу — если ошибка повторится, это ошибка
            на нашей стороне, и мы её исправим.
          </p>
          <p className="error-screen__details">{this.state.message}</p>
        </main>
      );
    }
    return this.props.children;
  }
}
