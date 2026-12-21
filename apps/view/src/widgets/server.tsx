import type { OsInfo } from '@dashdot/common';
import { type Config, getEnabledItems } from '@dashdot/config';
import {
  faApple,
  faCentos,
  faDebian,
  faFedora,
  faGithub,
  faLinux,
  faRedhat,
  faSuse,
  faUbuntu,
  faWindows,
  type IconDefinition,
} from '@fortawesome/free-brands-svg-icons';
import { faServer } from '@fortawesome/free-solid-svg-icons';
import {
  FontAwesomeIcon,
  type FontAwesomeIconProps,
} from '@fortawesome/react-fontawesome';
import { Button, Tooltip } from 'antd';
import { fromUrl, ParseResultType, parseDomain } from 'parse-domain';
import { toUnicode } from 'punycode';
import { type FC, useEffect, useMemo, useState } from 'react';
import { InfoTable } from '../components/info-table';
import { ThemedText } from '../components/text';
import { WidgetSwitch } from '../components/widget-switch';
import { useIsMobile } from '../services/mobile';
import { useSetting } from '../services/settings';
import { useTheme } from '../theme/theme-provider';
import { cn } from '../utils/cn';
import { toInfoTable } from '../utils/format';

const headingPartClasses =
  'max-w-full overflow-hidden pb-[5px] text-ellipsis whitespace-nowrap';

const serverNameClasses =
  'relative bottom-[-3px] mt-[32px] font-bold underline decoration-primary';

const ServerIcon: FC<{ os: string } & Omit<FontAwesomeIconProps, 'icon'>> = ({
  os,
  ...iconProps
}) => {
  const theme = useTheme();

  let icon: IconDefinition = faServer;

  if (os.includes('ubuntu')) {
    icon = faUbuntu;
  } else if (os.includes('debian')) {
    icon = faDebian;
  } else if (os.includes('suse')) {
    icon = faSuse;
  } else if (os.includes('redhat')) {
    icon = faRedhat;
  } else if (os.includes('fedora')) {
    icon = faFedora;
  } else if (os.includes('centos')) {
    icon = faCentos;
  } else if (os.includes('linux')) {
    icon = faLinux;
  } else if (
    os.includes('mac') ||
    os.includes('osx') ||
    os.includes('darwin') ||
    os.includes('apple')
  ) {
    icon = faApple;
  } else if (os.includes('win')) {
    icon = faWindows;
  }

  return (
    <FontAwesomeIcon
      color={theme.colors.text}
      {...iconProps}
      // Important, as the font size of FontAwesome (size="2x") would win otherwise
      className={cn(
        'pointer-events-none absolute top-1/2 left-1/2 -translate-1/2 text-[17rem]! opacity-5',
        iconProps.className,
      )}
      icon={icon}
    />
  );
};

type ServerWidgetProps = {
  data: OsInfo;
  config: Config;
};

export const ServerWidget: FC<ServerWidgetProps> = ({ data, config }) => {
  const isMobile = useIsMobile();
  const [darkMode, setDarkMode] = useSetting('darkMode');
  const [uptime, setUptime] = useState(0);

  const override = config.os.override;
  const days = Math.floor(uptime / (24 * 60 * 60));
  const hours = Math.floor((uptime % (24 * 60 * 60)) / (60 * 60));
  const minutes = Math.floor((uptime % (60 * 60)) / 60);

  // Client-side calculation of uptime
  useEffect(() => {
    const uptime = data.uptime ?? 0;

    let interval: ReturnType<typeof setInterval>;
    if (uptime > 0) {
      const startTime = Date.now();

      setUptime(uptime);
      interval = setInterval(() => {
        const passedTime = (Date.now() - startTime) / 1000;
        setUptime(uptime + passedTime);
      }, 1000);
    }

    return () => clearInterval(interval);
  }, [data.uptime]);

  const host = useMemo(() => {
    if (config.os.host.custom) return config.os.host.custom;

    const href = window.location.href;
    const result = parseDomain(fromUrl(href));

    if (result.type === ParseResultType.Listed) {
      const { domain, topLevelDomains } = result;
      return [toUnicode(domain ?? ''), ...topLevelDomains].join('.');
    } else {
      return undefined;
    }
  }, [config.os.host.custom]);

  const uptimeStr =
    (days ? `${days} days\n` : '') +
    (hours ? `${hours} hours\n` : '') +
    (minutes ? `${minutes} minutes` : '');
  const distro = data.distro;
  const platform = data.platform;
  const os = override.os ?? `${distro} ${data.release}`;
  const arch = override.arch ?? data.arch;

  const ghBtn = (
    <Button
      className="border-none! bg-transparent! [&:active_svg]:text-primary! [&_svg]:text-fg!"
      ghost
      shape="circle"
      icon={<FontAwesomeIcon icon={faGithub} />}
      href="https://github.com/MauriceNino/dashdot"
      target="_blank"
      aria-label="GitHub Link"
    />
  );

  return (
    <div className="relative flex max-w-full flex-1 flex-col p-[25px]">
      <div className="flex flex-row">
        {config.general.show_dash_version === 'icon_hover' ? (
          <Tooltip placement="right" title={data.dash_version}>
            {ghBtn}
          </Tooltip>
        ) : (
          ghBtn
        )}
      </div>

      {config.general.color_scheme === 'auto' && (
        <WidgetSwitch
          label="Dark Mode"
          checked={darkMode}
          onChange={() => setDarkMode(!darkMode)}
        />
      )}

      <ThemedText className="mt-[31px] mb-[15px] flex w-full flex-row flex-wrap items-end justify-center gap-x-[15px] text-[2rem]">
        {config.os.host.show && host ? (
          <>
            <span className={cn(headingPartClasses, 'text-[1.5rem]')}>
              Dashdot
            </span>
            <span className={cn(headingPartClasses, serverNameClasses)}>
              {host}
            </span>
          </>
        ) : (
          <span
            className={cn(
              headingPartClasses,
              serverNameClasses,
              'mt-[18px] text-[3rem]',
            )}
          >
            Dashdot
          </span>
        )}
      </ThemedText>

      <InfoTable
        className={cn(
          'w-full px-[5px] pt-[15px]',
          isMobile ? 'pb-[15px]' : 'pb-[5px]',
        )}
        infos={toInfoTable(getEnabledItems(config.os.labels), {
          os: { label: 'OS', value: os },
          arch: { label: 'Arch', value: arch },
          up_since: { label: 'Up since', value: uptimeStr },
          dash_version: { label: 'Dashdot Version', value: data.dash_version },
        })}
        page={0}
        itemsPerPage={7}
      />

      <ServerIcon
        os={(override.os ?? distro + platform).toLowerCase()}
        size="2x"
      />
    </div>
  );
};
