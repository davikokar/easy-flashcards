import { useMemo } from 'react';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from './types';

/** Callbacks that open the New list or Edit list screen from any screen inside the tabs. */
export function useOpenDeckListEditor(): {
  openNew: () => void;
  openEdit: (listId: string) => void;
} {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  return useMemo(
    () => ({
      openNew: () => navigation.navigate('NewDeckList'),
      openEdit: (listId: string) => navigation.navigate('EditDeckList', { listId }),
    }),
    [navigation],
  );
}
