import { router } from 'expo-router';
import { EmptyState, Screen } from '../src/components';

export default function NotFound() {
  return (
    <Screen>
      <EmptyState icon="compass" title="Página não encontrada" message="O endereço pode ter mudado." actionLabel="Voltar ao início" onAction={() => router.replace('/')} />
    </Screen>
  );
}
