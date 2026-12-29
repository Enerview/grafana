package conversion

import (
	"testing"

	"github.com/stretchr/testify/assert"

	dashv2alpha1 "github.com/grafana/grafana/apps/dashboard/pkg/apis/dashboard/v2alpha1"
)

func TestTransformVariableSortToEnum_RoundTrip(t *testing.T) {
	cases := map[int]dashv2alpha1.DashboardVariableSort{
		0: dashv2alpha1.DashboardVariableSortDisabled,
		1: dashv2alpha1.DashboardVariableSortAlphabeticalAsc,
		2: dashv2alpha1.DashboardVariableSortAlphabeticalDesc,
		3: dashv2alpha1.DashboardVariableSortNumericalAsc,
		4: dashv2alpha1.DashboardVariableSortNumericalDesc,
		5: dashv2alpha1.DashboardVariableSortAlphabeticalCaseInsensitiveAsc,
		6: dashv2alpha1.DashboardVariableSortAlphabeticalCaseInsensitiveDesc,
		7: dashv2alpha1.DashboardVariableSortNaturalAsc,
		8: dashv2alpha1.DashboardVariableSortNaturalDesc,
	}
	for v1, v2 := range cases {
		assert.Equal(t, v2, transformVariableSortToEnum(v1), "int %d", v1)
		assert.Equal(t, v2, transformVariableSortToEnum(float64(v1)), "float64 %d", v1)
		assert.Equal(t, v1, transformVariableSortFromEnum(v2), "back to v1 %s", v2)
	}
}
