import { useCallback, useMemo } from 'react';
import { View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { searchSchools } from '@travessia/shared';
import { Card, EmptyState, ErrorState, IconButton, LargeTitle, Screen, SkeletonList, Text, useToast } from '../../src/components';
import { repo } from '../../src/data';
import { SchoolCard } from '../../src/features/cards';
import { useAsync } from '../../src/lib/hooks';
import { loginHref, useCatalog, useSession } from '../../src/lib/session';
import { colors, space } from '../../src/theme';

export default function FavoritesScreen() {
  const { user } = useSession();
  const catalog = useCatalog();
  const toast = useToast();
  const favorites = useAsync(() => repo.favorites.list(), [user?.id], { enabled: !!user });

  useFocusEffect(
    useCallback(() => {
      if (user) void favorites.reload();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [user?.id]),
  );

  const allSchools = useMemo(() => searchSchools(catalog, {}), [catalog]);

  if (!user) {
    return (
      <Screen inTabs>
        <LargeTitle title="Favoritos" />
        <EmptyState
          icon="heart"
          title="Guarde escolas e cursos"
          message="Entre na sua conta para salvar favoritos e comparar depois."
          actionLabel="Entrar"
          onAction={() => router.push(loginHref('/favorites'))}
        />
      </Screen>
    );
  }

  const remove = async (kind: 'school' | 'course', refId: string) => {
    await repo.favorites.toggle(kind, refId);
    favorites.setData((list) => (list ?? []).filter((f) => !(f.kind === kind && f.refId === refId)));
    toast('Removido dos favoritos');
  };

  const schools = (favorites.data ?? []).filter((f) => f.kind === 'school');
  const courses = (favorites.data ?? []).filter((f) => f.kind === 'course');

  return (
    <Screen inTabs>
      <LargeTitle title="Favoritos" subtitle="Escolas e cursos que você guardou" />
      {favorites.loading && !favorites.data ? (
        <SkeletonList count={2} height={160} />
      ) : favorites.error ? (
        <ErrorState message={favorites.error} onRetry={favorites.reload} />
      ) : !favorites.data?.length ? (
        <EmptyState
          icon="heart"
          title="Nenhum favorito ainda"
          message="Toque no coração na página de uma escola ou curso para guardar aqui."
          actionLabel="Explorar escolas"
          onAction={() => router.push('/explore')}
        />
      ) : (
        <View style={{ gap: space.xl }}>
          {schools.length ? (
            <View style={{ gap: space.md }}>
              <Text variant="h3">Escolas</Text>
              {schools.map((f) => {
                const result = allSchools.find((r) => r.school.id === f.refId);
                if (!result) return null;
                return (
                  <SchoolCard
                    key={f.refId}
                    result={result}
                    right={<IconButton icon="heart" label="Remover dos favoritos" color={colors.danger} background={colors.dangerSoft} onPress={() => void remove('school', f.refId)} />}
                  />
                );
              })}
            </View>
          ) : null}
          {courses.length ? (
            <View style={{ gap: space.md }}>
              <Text variant="h3">Cursos</Text>
              {courses.map((f) => {
                const course = catalog.course(f.refId);
                const school = catalog.school(course?.schoolId);
                const city = catalog.city(school?.cityId);
                if (!course || !school) return null;
                return (
                  <Card key={f.refId} onPress={() => router.push(`/course/${course.id}`)}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
                      <View style={{ flex: 1 }}>
                        <Text variant="bodyStrong">{course.name}</Text>
                        <Text variant="small" color={colors.textMuted}>
                          {school.name} · {city?.name}
                        </Text>
                      </View>
                      <IconButton icon="heart" label="Remover dos favoritos" color={colors.danger} background={colors.dangerSoft} onPress={() => void remove('course', f.refId)} />
                    </View>
                  </Card>
                );
              })}
            </View>
          ) : null}
        </View>
      )}
    </Screen>
  );
}
