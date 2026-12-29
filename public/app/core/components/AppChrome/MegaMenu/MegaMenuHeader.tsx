import { css } from '@emotion/css';

import { type GrafanaTheme2 } from '@grafana/data';
import { Stack, useStyles2 } from '@grafana/ui';
import { useHomeNav } from 'app/core/hooks/useHomeNav';

import { HomeLogo, HomeTitle } from '../../Branding/Branding';
import { OrganizationSwitcher } from '../OrganizationSwitcher/OrganizationSwitcher';
import { getChromeHeaderLevelHeight } from '../TopBar/useChromeHeaderHeight';

export interface Props {
  toggleSidebar: (isMinimized?: boolean) => void;
  isMinimizeDockedView: boolean;
}

export const DOCK_MENU_BUTTON_ID = 'dock-menu-button';
export const MEGA_MENU_HEADER_TOGGLE_ID = 'mega-menu-header-toggle';
/**
 * Kept for the focus helper in utils.ts. The Enerview menu has no docked menu toggle in its header.
 */
export const DOCKED_MENU_TOGGLE_ID = 'docked-mega-menu-toggle';

export function MegaMenuHeader({ toggleSidebar, isMinimizeDockedView }: Props) {
  const homeNav = useHomeNav();
  const styles = useStyles2(getStyles);

  return (
    <div className={styles.header}>
      <Stack alignItems="center" minWidth={0} gap={1}>
        <HomeLogo homeNav={homeNav} />
        <OrganizationSwitcher>
          {!isMinimizeDockedView && (
            <HomeTitle homeNav={homeNav} onClick={() => toggleSidebar(!isMinimizeDockedView)} />
          )}
        </OrganizationSwitcher>
      </Stack>
      <div className={styles.flexGrow} />
      <div
        id="mega-menu-insertable-buttons"
        style={{
          display: isMinimizeDockedView ? 'none' : undefined,
        }}
      />
    </div>
  );
}

MegaMenuHeader.displayName = 'MegaMenuHeader';

const getStyles = (theme: GrafanaTheme2) => ({
  header: css({
    alignItems: 'center',
    borderBottom: `1px solid ${theme.colors.border.weak}`,
    display: 'flex',
    gap: theme.spacing(1),
    justifyContent: 'space-between',
    padding: theme.spacing(0, 1, 0, 0.75),
    height: getChromeHeaderLevelHeight(),
    flexShrink: 0,
  }),
  flexGrow: css({ flexGrow: 1 }),
});
